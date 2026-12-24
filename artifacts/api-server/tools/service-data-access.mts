/**
 * Which tables each service's code can touch, compared with who owns them.
 *
 *   pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tools/service-data-access.mts          # rewrite outputs
 *   pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tools/service-data-access.mts --check  # CI: fail on new coupling
 *
 * For each service it follows the imports of the routers it mounts (and its background jobs), and
 * collects every Drizzle table those files import from @workspace/db or name in raw SQL. A router
 * file shared by two services counts for both, so this over-approximates. Outputs:
 * - src/services/data-access.json: what each service reaches. --check fails if any service reaches
 *   another service's table (zero tolerance: use the owner's gRPC API or events), if a table has no
 *   owner, or if this file is out of date.
 * - docs/service-data-access.md: the report.
 * - deploy/postgres/service-roles.sql: one database role per service, granted its own tables only.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@workspace/db/schema";
import { SERVICE_ROUTERS, SERVICES, type ServiceName } from "../src/services/registry.ts";
import { TABLE_OWNERS, ownerOfTable } from "../src/services/data-ownership.ts";
import { CROSS_SERVICE_REFERENCES } from "@workspace/db/schema";
import { RPC_FILES } from "../src/rpc/files.ts";
import { CONSUMER_GROUPS, SUBSCRIPTIONS } from "../src/services/messaging.ts";
import { PLATFORM_SLICES } from "../src/services/platform-slices.ts";

/** Handler files of each consumer group (src/lib/kafka/handlers.ts loads them lazily). */
const HANDLER_FILES: Record<string, string> = { profile: "src/lib/profile.ts", notifications: "src/lib/communication/notifications.ts",
  "identity-assessments": "src/lib/identity/assessment-results.ts",
  "identity-directory": "src/lib/identity/directory.ts",
  "profile-directory": "src/lib/profile-directory.ts",
  "learning-directory": "src/lib/learning-directory.ts",
  "communication-directory": "src/lib/communication/directory.ts",
  "projects-directory": "src/lib/projects-directory.ts",
  "ai-usage": "src/lib/ai-usage-store.ts",
  ...Object.fromEntries(["profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt"]
    .map((service) => [`${service}-erasure`, `src/lib/erasure/plans/${service}.ts`])),
  "identity-erasure": "src/lib/identity/erasure.ts",
};
const CONSUMER_FILES = Object.fromEntries(SERVICES.map((service) => [service, CONSUMER_GROUPS
  .filter((group) => SUBSCRIPTIONS[group].owner === service).map((group) => {
    const file = HANDLER_FILES[group];
    if (!file) throw new Error(`Add consumer group ${group} to HANDLER_FILES`);
    return file;
  })])) as Record<ServiceName, string[]>;

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(apiDir, "../..");
const check = process.argv.includes("--check");
const explain = process.argv.includes("--explain");

// Every Drizzle table: export name -> SQL name.
const tableOfExport = new Map<string, string>();
for (const [name, value] of Object.entries(schema)) if (is(value, PgTable)) tableOfExport.set(name, getTableName(value as PgTable));
const allTables = new Set(tableOfExport.values());

// Router names -> files, from the imports in routes/index.ts.
const indexSource = await readFile(path.join(apiDir, "src/routes/index.ts"), "utf8");
const fileOfVariable = new Map([...indexSource.matchAll(/^import (\w+) from "\.\/([\w-]+)";$/gm)].map((m) => [m[1]!, m[2]!]));
const routersBlock = indexSource.slice(indexSource.indexOf("export const ROUTERS"), indexSource.indexOf("satisfies"));
const fileOfRouter = new Map([...routersBlock.matchAll(/(\w+): (\w+Router)/g)].map((m) => [m[1]!, `src/routes/${fileOfVariable.get(m[2]!)}.ts`]));

/** Modules each process also runs, beyond its routers. */
const EVERY_PROCESS = [
  "src/lib/content-loader.ts", "src/lib/events.ts", "src/lib/shared-limits.ts", "src/lib/scheduler-lease.ts",
  "src/lib/kafka/relay.ts", "src/lib/kafka/consumer.ts", "src/lib/kafka/replay.ts",
];
/** Scheduled work each owner runs (src/index.ts). */
const BACKGROUND: Partial<Record<ServiceName, string[]>> = {
  identity: ["src/lib/gateway-proxy.ts", "src/lib/identity/assessment-reminders.ts", "src/lib/identity/erasure.ts"],
  learning: ["src/lib/learning-reminders.ts", "src/lib/storage-deletions.ts"],
  projects: ["src/lib/projects-reminders.ts", "src/lib/storage-deletions.ts"],
  communication: ["src/lib/chat-realtime.ts", "src/lib/notification-scheduler.ts", "src/lib/storage-deletions.ts"],
  profile: ["src/lib/profile.ts"],
  jobhunt: ["src/lib/jobhunt-indexer.ts", "src/lib/jobhunt-notice-reader.ts", "src/lib/jobhunt-reminders.ts"],
};

/** Local import graph, file -> files it imports, filled as entries are bundled. */
const importsOf = new Map<string, string[]>();
async function localImports(entry: string): Promise<string[]> {
  const result = await build({
    entryPoints: [path.join(apiDir, entry)], bundle: true, write: false, metafile: true, platform: "node", format: "esm",
    packages: "external", logLevel: "silent", absWorkingDir: apiDir,
  });
  for (const [file, input] of Object.entries(result.metafile.inputs)) {
    if (file.startsWith("src/")) importsOf.set(file, input.imports.map((i) => i.path).filter((p) => p.startsWith("src/")));
  }
  return Object.keys(result.metafile.inputs).filter((file) => file.startsWith("src/"));
}

/** Shortest import chain from one of the entries to a file. */
function chainTo(entries: string[], target: string): string[] {
  const previous = new Map<string, string | null>(entries.map((e) => [e, null]));
  const queue = [...entries];
  while (queue.length) {
    const file = queue.shift()!;
    if (file === target) break;
    for (const next of importsOf.get(file) ?? []) if (!previous.has(next)) { previous.set(next, file); queue.push(next); }
  }
  if (!previous.has(target)) return [target];
  const chain: string[] = [];
  for (let at: string | null | undefined = target; at; at = previous.get(at)) chain.unshift(at);
  return chain;
}

const RAW_SQL_TABLE = /\b(?:from|join|into|update)\s+"?([a-z][a-z0-9_]*)"?/gi;
const tablesInFile = new Map<string, Set<string>>();
async function tablesIn(file: string): Promise<Set<string>> {
  const cached = tablesInFile.get(file);
  if (cached) return cached;
  const source = await readFile(path.join(apiDir, file), "utf8");
  const found = new Set<string>();
  // A namespace import would hide which tables are used: refuse it.
  if (/import\s*\*\s*as\s+\w+\s+from\s*"@workspace\/db(?:\/schema)?"|import\(\s*"@workspace\/db/.test(source)) {
    throw new Error(`${file}: import tables from @workspace/db by name, so this tool can see them.`);
  }
  for (const match of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@workspace\/db(?:\/schema)?"/g)) {
    for (const part of match[1]!.split(",")) {
      const name = part.trim();
      if (!name || name.startsWith("type ")) continue;
      const table = tableOfExport.get(name.split(/\s+as\s+/)[0]!.trim());
      if (table) found.add(table);
    }
  }
  // Comments name tables in prose ("read from content_documents"); only code counts.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  for (const match of code.matchAll(RAW_SQL_TABLE)) if (allTables.has(match[1]!)) found.add(match[1]!);
  tablesInFile.set(file, found);
  return found;
}

type Access = { owned: string[]; platform: string[]; foreign: Record<string, string[]> };
const access = {} as Record<ServiceName, Access>;
for (const service of SERVICES) {
  const entries = [
    ...SERVICE_ROUTERS[service].map((router) => fileOfRouter.get(router)!), ...EVERY_PROCESS, ...(BACKGROUND[service] ?? []),
    // The gRPC methods it serves and the handlers of its consumer groups run in its process too.
    ...(RPC_FILES[service] ?? []), ...CONSUMER_FILES[service],
  ];
  const files = new Set((await Promise.all(entries.map(localImports))).flat());
  const tables = new Set<string>();
  for (const file of files) for (const table of await tablesIn(file)) tables.add(table);
  const foreign: Record<string, string[]> = {};
  const owned: string[] = [];
  const platform: string[] = [];
  for (const table of [...tables].sort()) {
    const owner = ownerOfTable(table);
    if (owner === service) owned.push(table);
    else if (owner === "platform") platform.push(table);
    else (foreign[owner ?? "unowned"] ??= []).push(table);
  }
  access[service] = { owned, platform, foreign };
  if (explain) {
    const crossTables = Object.entries(foreign).flatMap(([owner, ts]) => ts.map((t) => ({ owner, t })));
    if (crossTables.length) console.log(`\n## ${service}`);
    for (const { owner, t } of crossTables) {
      const users = [...files].filter((file) => tablesInFile.get(file)?.has(t)).sort();
      console.log(`- ${t} (${owner})`);
      for (const file of users) console.log(`    ${chainTo(entries, file).map((f) => f.replace(/^src\//, "")).join(" > ")}`);
    }
  }
}
if (explain) process.exit(0);

const unowned = [...allTables].filter((table) => !ownerOfTable(table)).sort();
const listedButMissing = Object.values(TABLE_OWNERS).flat().filter((table) => !allTables.has(table)).sort();
const baselinePath = path.join(apiDir, "src/services/data-access.json");

/** What this tool writes; --check compares instead, so a stale file fails CI too. */
const outputs = new Map<string, string>();
outputs.set(baselinePath, `${JSON.stringify(access, null, 2)}\n`);


const role = (service: ServiceName) => `adhyayaan_${service}`;
const quoted = (tables: Iterable<string>) => [...tables].map((t) => `"${t}"`).join(", ");
const sqlString = (text: string) => `'${text.replaceAll("'", "''")}'`;
const SLICED = PLATFORM_SLICES;
const sqlLines = [
  "-- Generated by artifacts/api-server/tools/service-data-access.mts. Do not edit by hand.",
  "-- Database roles per service (phase 3; docs/migration-progress.md, \"Phase 3\"). Apply with psql as the database owner",
  "-- after every schema push: it is idempotent, and it first revokes, so a grant can only shrink to what the code needs.",
  "--   adhyayaan_<service>          runtime group: SELECT/INSERT/UPDATE/DELETE on the service's own tables only",
  "--   adhyayaan_<service>_owner    migration group: owns the service's database from phase 4 (schema pushes only)",
  "--   adhyayaan_monolith           SERVICE=all, the rollback target: member of every runtime group",
  "-- Logins (with passwords) are made by deploy/postgres/create-logins.sh: adhyayaan_<service>_app IN ROLE adhyayaan_<service>,",
  "-- adhyayaan_<service>_migrate IN ROLE adhyayaan_<service>_owner. Other services' data is reached through their gRPC APIs",
  "-- and events; CI (--check) fails on any cross-service access in code, and these grants refuse it in the database.",
  "-- The plumbing tables every service has a copy of are shared on one database until phase 4; row-level security keeps",
  "-- each service to its own rows of them (its outbox, its consumer groups, its tombstones, its file deletions).",
  "\\set ON_ERROR_STOP on",
  "BEGIN;",
  "SET LOCAL client_min_messages = warning;",
  "-- A service moved to its own database (tools/database-move.mts records it in adhyayaan_ops.database_moves) gets no grants",
  "-- here: its old tables are kept read-only for the rollback window and written only by reverse replication.",
  "CREATE FUNCTION pg_temp.adhyayaan_moved(service text) RETURNS boolean LANGUAGE plpgsql AS $$ DECLARE last_step text; BEGIN",
  "  IF to_regclass('adhyayaan_ops.database_moves') IS NULL THEN RETURN false; END IF;",
  "  EXECUTE 'SELECT step FROM adhyayaan_ops.database_moves WHERE service = $1 AND outcome = ''done'' AND step IN (''cutover'', ''rollback'') ORDER BY id DESC LIMIT 1'",
  "    INTO last_step USING service;",
  "  RETURN last_step IS NOT DISTINCT FROM 'cutover';",
  "END $$;",
  "DO $$ BEGIN CREATE ROLE adhyayaan_monolith NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;",
  "",
];
for (const service of SERVICES) {
  const ownTables = [...new Set([...TABLE_OWNERS[service], ...TABLE_OWNERS.platform])];
  sqlLines.push(
    `-- ${service}`,
    `DO $$ BEGIN CREATE ROLE ${role(service)} NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
    `DO $$ BEGIN CREATE ROLE ${role(service)}_owner NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
    `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role(service)};`,
    `REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${role(service)};`,
    `GRANT USAGE ON SCHEMA public TO ${role(service)};`,
    `DO $$ BEGIN IF NOT pg_temp.adhyayaan_moved(${sqlString(service)}) THEN GRANT SELECT, INSERT, UPDATE, DELETE ON ${quoted(ownTables)} TO ${role(service)}; END IF; END $$;`,
    // Only the sequences behind the service's own serial and identity columns.
    `DO $$ DECLARE seq text; BEGIN IF pg_temp.adhyayaan_moved(${sqlString(service)}) THEN RETURN; END IF; FOR seq IN SELECT pg_get_serial_sequence(format('%I', c.relname), a.attname) FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid`
      + ` WHERE c.relnamespace = 'public'::regnamespace AND c.relname = ANY (ARRAY[${ownTables.map(sqlString).join(", ")}]) AND a.attnum > 0 AND NOT a.attisdropped`
      + ` AND pg_get_serial_sequence(format('%I', c.relname), a.attname) IS NOT NULL LOOP EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO ${role(service)}', seq); END LOOP; END $$;`,
    `GRANT ${role(service)} TO adhyayaan_monolith;`,
    "",
  );
}
sqlLines.push("-- Row-level security on the shared plumbing tables. The table owner (the shared credential, kept for rollback) is not subject to it.");
for (const [table, condition] of Object.entries(SLICED)) {
  sqlLines.push(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
  for (const service of SERVICES) {
    sqlLines.push(
      `DROP POLICY IF EXISTS ${role(service)}_rows ON "${table}";`,
      `CREATE POLICY ${role(service)}_rows ON "${table}" TO ${role(service)} USING (${condition(service)}) WITH CHECK (${condition(service)});`,
    );
  }
}
sqlLines.push("COMMIT;", "");
outputs.set(path.join(repoDir, "deploy/postgres/service-roles.sql"), sqlLines.join("\n"));

const report = [
  "# Service data access",
  "",
  "Generated by `artifacts/api-server/tools/service-data-access.mts`. Do not edit by hand. It lists the tables each service's code can reach, by owner (see [service design](service-design.md#5-data-ownership-in-postgres)).",
  "",
  "A cross-service entry would be code reaching straight into another service's tables. There must be none: CI runs this tool with `--check` and fails on any. Use the owner's gRPC API or its events instead.",
  "",
  "A router file shared by two services counts for both, so this over-states some access.",
  "",
  "| Service | Own tables used | Cross-service tables |",
  "| --- | ---: | --- |",
  ...SERVICES.map((service) => {
    const { owned, foreign } = access[service];
    const cross = Object.entries(foreign).map(([owner, tables]) => `**${owner}**: ${tables.map((t) => `\`${t}\``).join(", ")}`).join("<br>");
    return `| ${service} | ${owned.length} | ${cross || "none"} |`;
  }),
  "",
  `Totals: ${allTables.size} tables, ${SERVICES.reduce((sum, service) => sum + Object.values(access[service].foreign).flat().length, 0)} cross-service table uses.`,
  "",
];
outputs.set(path.join(repoDir, "docs/service-data-access.md"), report.join("\n"));
// Each service's own database schema (phase 4): its tables plus its copy of the platform plumbing, for drizzle-kit
// (lib/db/drizzle.service.config.ts). Exports by name from the shared schema, so the definitions stay in one place.
const exportOfTable = new Map([...tableOfExport].map(([name, table]) => [table, name]));
for (const service of SERVICES) {
  const names = [...TABLE_OWNERS[service], ...TABLE_OWNERS.platform].map((table) => exportOfTable.get(table)!).sort();
  outputs.set(path.join(repoDir, `lib/db/src/services/${service}.ts`), [
    "// Generated by artifacts/api-server/tools/service-data-access.mts. Do not edit by hand.",
    `// The tables of ${service}'s own database (src/services/data-ownership.ts), for drizzle.service.config.ts.`,
    `export { ${names.join(", ")} } from "../schema";`,
    "",
  ].join("\n"));
}

// Rows whose learner or enrolment no longer exists, for each reference that used to be a foreign key (shared database only).
outputs.set(path.join(repoDir, "deploy/postgres/orphans.sql"), [
  "-- Generated by artifacts/api-server/tools/service-data-access.mts. Do not edit by hand.",
  "-- On the shared database: rows that point at a learner or enrolment that no longer exists, per column that used to be a",
  "-- cross-service foreign key (lib/db/src/schema/references.ts). Read-only. Every count should be 0: the erasure path removes",
  "-- such rows. Run: psql \"$OWNER_URL\" -X -f deploy/postgres/orphans.sql",
  CROSS_SERVICE_REFERENCES.map((ref) => `SELECT '${ref.table}.${ref.column}' AS reference, count(*) AS orphans FROM "${ref.table}" t`
    + ` WHERE t."${ref.column}" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "${ref.references}" r WHERE r.id = t."${ref.column}")`).join("\nUNION ALL\n") + "\nORDER BY orphans DESC, reference;",
  "",
].join("\n"));

if (check) {
  const problems: string[] = [];
  if (unowned.length) problems.push(`Tables without an owner in src/services/data-ownership.ts: ${unowned.join(", ")}`);
  if (listedButMissing.length) problems.push(`Owned tables that no longer exist: ${listedButMissing.join(", ")}`);
  for (const service of SERVICES) {
    const reached = Object.entries(access[service].foreign).flatMap(([owner, tables]) => tables.map((table) => `${table} (${owner})`));
    if (reached.length) problems.push(`${service} reaches into another service's tables: ${reached.join(", ")}. Use the owner's gRPC API or its events (run with --explain to see the import chains).`);
  }
  for (const [file, text] of outputs) {
    if ((await readFile(file, "utf8").catch(() => "")) !== text) problems.push(`${path.relative(repoDir, file)} is out of date: rerun this tool and commit its outputs.`);
  }
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
  console.log("No service reaches another service's tables, and the generated files are current.");
  process.exit(0);
}
if (unowned.length || listedButMissing.length) {
  console.error(`Fix ownership first. Unowned: ${unowned.join(", ") || "none"}. Missing: ${listedButMissing.join(", ") || "none"}.`);
  process.exit(1);
}
await mkdir(path.join(repoDir, "deploy/postgres"), { recursive: true });
await mkdir(path.join(repoDir, "lib/db/src/services"), { recursive: true });
for (const [file, text] of outputs) await writeFile(file, text);
console.log(`Wrote src/services/data-access.json, docs/service-data-access.md, deploy/postgres/service-roles.sql and orphans.sql (${allTables.size} tables).`);

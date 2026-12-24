// No database: checks the erasure plans against the Drizzle schema (risk R1 in docs/communication-migration-plan.md).
import assert from "node:assert/strict";
import test from "node:test";

process.env.DATABASE_URL ??= "postgresql://unused@127.0.0.1:1/unused"; // the pool is never used here
const schema = await import("@workspace/db/schema");
const { getTableName, is } = await import("drizzle-orm");
const { PgTable, getTableConfig } = await import("drizzle-orm/pg-core");
const { ERASURE_PLANS } = await import("../src/lib/erasure/plans/index");
const { ownerOfTable } = await import("../src/services/data-ownership");
const { SERVICES } = await import("../src/services/registry");

type Plan = (typeof ERASURE_PLANS)[keyof typeof ERASURE_PLANS];
const tables = Object.values(schema).filter((value) => is(value, PgTable)) as InstanceType<typeof PgTable>[];
const ruleKey = (table: string, column: string) => `${table}.${column}`;
const rulesOf = (plan: Plan) => new Map(plan.rules.map((rule) => [ruleKey(getTableName(rule.table), rule.column.name), rule.action]));

/** Learner-keyed columns that never had a foreign key (rooms are seeded from events, not joined). */
const UNREFERENCED_LEARNER_COLUMNS: Record<string, string[]> = { communication_mentorship_rooms: ["learner_id", "guide_id"] };

/** Kept on purpose after an erasure: the audit record of the erasure itself, which holds the opaque id and nothing else. */
const KEPT_AFTER_ERASURE = ["identity_erasure_requests.learner_id"];

type Reference = { table: string; column: string; references: string; onDelete: string | undefined };
/** What deleting a learner or an enrolment did to each column: the foreign keys still in the schema plus the registry of dropped ones. */
const references: Reference[] = [
  ...tables.flatMap((table) => {
    const config = getTableConfig(table);
    return config.foreignKeys.map((fk) => {
      const reference = fk.reference();
      return { table: config.name, column: reference.columns[0]!.name, references: getTableName(reference.foreignTable), onDelete: fk.onDelete };
    });
  }),
  ...schema.CROSS_SERVICE_REFERENCES,
];

test("no foreign key crosses services: each such column is in the registry instead", () => {
  const crossing = references.filter((ref) => !schema.CROSS_SERVICE_REFERENCES.includes(ref as never) && ownerOfTable(ref.table) !== ownerOfTable(ref.references));
  assert.deepEqual(crossing.map((ref) => `${ref.table}.${ref.column} -> ${ref.references}`), []);
  for (const ref of schema.CROSS_SERVICE_REFERENCES) {
    const table = tables.find((candidate) => getTableName(candidate) === ref.table);
    assert.ok(table && getTableConfig(table).columns.some((column) => column.name === ref.column), `${ref.table}.${ref.column} no longer exists`);
  }
});

test("every column that refers to a learner has a matching erasure rule in its owner's plan", () => {
  const missing: string[] = [];
  for (const ref of references.filter((candidate) => candidate.references === "learners")) {
    const owner = ownerOfTable(ref.table);
    assert.ok(owner && owner !== "platform", `${ref.table} refers to learners but has no service owner`);
    const expected = ref.onDelete === "cascade" ? "delete" : ref.onDelete === "set null" ? "null" : null;
    assert.ok(expected, `${ref.table}: a reference to learners must cascade or set null, not ${ref.onDelete}`);
    const action = rulesOf(ERASURE_PLANS[owner]).get(ruleKey(ref.table, ref.column));
    if (action !== expected) missing.push(`${owner}: ${ref.table}.${ref.column} needs "${expected}" (has ${action ?? "nothing"})`);
  }
  assert.deepEqual(missing, []);
});

test("learner-keyed columns without any reference are covered too", () => {
  for (const [table, columns] of Object.entries(UNREFERENCED_LEARNER_COLUMNS)) {
    const owner = ownerOfTable(table);
    assert.ok(owner && owner !== "platform");
    for (const column of columns) assert.ok(rulesOf(ERASURE_PLANS[owner]).has(ruleKey(table, column)), `${table}.${column}`);
  }
});

test("a new column that looks like it names a person is declared somewhere", () => {
  const PERSON = /^(user|learner|guide|sender|recipient|actor|author|viewer|admin|student)_id$|^(created|reviewed|uploaded|removed|wrapped)_by$/;
  const declared = new Set([...KEPT_AFTER_ERASURE, ...references.map((ref) => ruleKey(ref.table, ref.column)),
    ...Object.entries(UNREFERENCED_LEARNER_COLUMNS).flatMap(([table, columns]) => columns.map((column) => ruleKey(table, column)))]);
  const undeclared: string[] = [];
  for (const table of tables) {
    const config = getTableConfig(table);
    const owner = ownerOfTable(config.name);
    // Directories are erased whole (plan.learnerDirectory / enrollmentDirectory); platform tables by lib/erasure/run.ts.
    if (owner === "platform" || /_(learner|enrollment)_directory$/.test(config.name)) continue;
    for (const column of config.columns) if (PERSON.test(column.name) && !declared.has(ruleKey(config.name, column.name))) undeclared.push(ruleKey(config.name, column.name));
  }
  assert.deepEqual(undeclared, [], "add these to CROSS_SERVICE_REFERENCES (lib/db/src/schema/references.ts) or UNREFERENCED_LEARNER_COLUMNS, and to the owner's erasure plan");
});

test("rows another service keeps for a learner's enrolments are erased by enrolment", () => {
  const missing: string[] = [];
  for (const ref of references.filter((candidate) => candidate.references === "learning_enrollments" && ownerOfTable(candidate.table) !== "learning")) {
    const owner = ownerOfTable(ref.table) as keyof typeof ERASURE_PLANS;
    const plan = ERASURE_PLANS[owner];
    const covered = (plan.byEnrollment ?? []).some((rule) => getTableName(rule.table) === ref.table && rule.column.name === ref.column);
    if (!covered || !plan.enrollmentsOf) missing.push(`${owner}: ${ref.table}.${ref.column}`);
  }
  assert.deepEqual(missing, []);
});

test("each service's directories are erased, and a plan touches only its own service's tables", () => {
  for (const service of SERVICES) {
    const plan = ERASURE_PLANS[service];
    for (const table of tables) {
      const name = getTableName(table);
      if (name === `${service}_learner_directory`) assert.equal(plan.learnerDirectory, table, `${service} learner directory`);
      if (name === `${service}_enrollment_directory`) assert.equal(plan.enrollmentDirectory, table, `${service} enrolment directory`);
    }
    for (const rule of [...plan.rules, ...(plan.byEnrollment ?? [])]) {
      assert.equal(ownerOfTable(getTableName(rule.table)), service, `${service} plan reaches ${getTableName(rule.table)}`);
    }
  }
});

test("tables that hold stored files are erased together with their files", () => {
  const withFiles = ["learning_enrollment_portfolio_files", "learning_guide_project_submission_files", "learning_mentorship_attachments", "learning_support_group_attachments"];
  for (const name of withFiles) {
    const owner = ownerOfTable(name) as keyof typeof ERASURE_PLANS;
    assert.ok(ERASURE_PLANS[owner].files, `${owner} must queue the files of ${name}`);
  }
  const objectColumns = tables.filter((table) => getTableConfig(table).columns.some((column) => column.name === "object_path")).map((table) => getTableName(table))
    .filter((name) => name !== "storage_deletions"); // the deletion queue itself
  assert.deepEqual(objectColumns.sort(), withFiles.sort(), "a new table with stored files needs an erasure files step");
});

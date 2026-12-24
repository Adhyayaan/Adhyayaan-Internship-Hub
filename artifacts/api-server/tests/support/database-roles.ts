// Phase 3 in tests: the database roles of deploy/postgres/service-roles.sql, with local logins, so each
// process runs with only its own service's grants (as in production).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repo = join(import.meta.dirname, "../../../..");
const SERVICES = ["identity", "profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt"];

/** Applies the roles to the (local test) database and returns DATABASE_URL_<SERVICE> for each process. */
export function serviceDatabaseUrls(adminUrl: string): Record<string, string> {
  const url = new URL(adminUrl);
  execFileSync("psql", [adminUrl, "-X", "-q", "-f", join(repo, "deploy/postgres/service-roles.sql")], { stdio: ["ignore", "ignore", "inherit"] });
  const out = mkdtempSync(join(tmpdir(), "adhyayaan-db-logins-"));
  execFileSync("bash", [join(repo, "deploy/postgres/create-logins.sh"), "--admin-url", adminUrl, "--host", url.hostname, "--port", url.port || "5432",
    "--database", url.pathname.slice(1), "--out", out, "--local"], { stdio: ["ignore", "ignore", "inherit"] });
  return Object.fromEntries(SERVICES.map((service) => [
    `DATABASE_URL_${service.toUpperCase()}`, readFileSync(join(out, `${service}.env`), "utf8").trim().replace(/^DATABASE_URL=/, ""),
  ]));
}

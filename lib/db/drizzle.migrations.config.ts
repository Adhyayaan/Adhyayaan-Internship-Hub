import { defineConfig } from "drizzle-kit";
import path from "path";

// Version-controlled migrations for one service's own database (deploy/migrations/<service>, docs/schema-migrations.md).
// Generate after a schema change; never edit a generated file once it has been applied anywhere:
//   SERVICE=reels pnpm --filter @workspace/db run migrations:generate --name add_reel_tags
// Apply with artifacts/api-server/tools/migrate.mts (plan, review, apply --approve <plan hash>).
const SERVICES = ["identity", "profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt"];
const service = process.env.SERVICE ?? "";
if (!SERVICES.includes(service)) throw new Error(`Set SERVICE to one of: ${SERVICES.join(", ")}`);

export default defineConfig({
  schema: path.join(__dirname, `./src/services/${service}.ts`),
  dialect: "postgresql",
  out: path.join(__dirname, `../../deploy/migrations/${service}`),
});

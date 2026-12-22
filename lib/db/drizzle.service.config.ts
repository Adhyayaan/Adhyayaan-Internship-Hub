import { defineConfig } from "drizzle-kit";
import path from "path";

// One service's own database (phase 4): only that service's tables and its copy of the platform tables.
//   SERVICE=reels DATABASE_URL=<reels database, as adhyayaan_reels_migrate> pnpm --filter @workspace/db run push:service
const SERVICES = ["identity", "profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt"];
const service = process.env.SERVICE ?? "";
if (!SERVICES.includes(service)) throw new Error(`Set SERVICE to one of: ${SERVICES.join(", ")}`);
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the service's own database");

export default defineConfig({
  schema: path.join(__dirname, `./src/services/${service}.ts`),
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL },
});

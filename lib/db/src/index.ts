import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL, keepAlive: true });
// An idle connection can drop (network blip, database restart). The pool discards it and opens a
// new one on the next query; without a listener the "error" event would crash the whole server.
pool.on("error", (error) => {
  console.error(`Database connection dropped: ${error.message}`);
});
export const db = drizzle(pool, { schema });

export * from "./schema";

import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Without these, one slow query or a transaction left open holds connections and every later request waits forever.
// Migrations, imports and database moves use their own clients, so these limits do not apply to them.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL, keepAlive: true,
  connectionTimeoutMillis: 10_000, statement_timeout: 30_000, idle_in_transaction_session_timeout: 60_000,
});
// An idle connection can drop (network blip, database restart). The pool discards it and opens a
// new one on the next query; without a listener the "error" event would crash the whole server.
pool.on("error", (error) => {
  console.error(`Database connection dropped: ${error.message}`);
});
export const db = drizzle(pool, { schema });

/** A connection outside the pool, for work that keeps one session open (advisory locks). */
export function dedicatedClient(): pg.Client {
  return new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
}

export * from "./schema";

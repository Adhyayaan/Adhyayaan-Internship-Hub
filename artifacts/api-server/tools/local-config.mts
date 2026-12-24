/**
 * The compose stack's addresses and development-only credentials (deploy/local/compose.yaml), shared by
 * tools/local-stack.mts and tools/import-snapshot.mts. Its own module, so neither has to import the other.
 */
import type { Service } from "./migrate.mts";

// Development-only credentials (deploy/local/compose.yaml). Never used outside this machine.
export const LOCAL = {
  pgHost: "127.0.0.1", pgPort: 15432, pgAdmin: "adhyayaan_local", pgAdminPassword: "local-postgres-password",
  kafka: "127.0.0.1:19092",
  redisApp: "redis://adhyayaan:local-redis-app-password@127.0.0.1:16379",
  redisAdmin: "redis://default:local-redis-password@127.0.0.1:16379",
  otlp: "http://127.0.0.1:4318",
  web: "http://localhost:5173",
} as const;
export const pgUrl = (user: string, password: string, database: string) =>
  `postgresql://${user}:${encodeURIComponent(password)}@${LOCAL.pgHost}:${LOCAL.pgPort}/${database}`;
export const adminUrl = (database = "postgres") => pgUrl(LOCAL.pgAdmin, LOCAL.pgAdminPassword, database);
export const databaseOf = (service: Service, prefix = "adhyayaan") => `${prefix}_${service}`;

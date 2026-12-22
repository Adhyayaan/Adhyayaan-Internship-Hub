import { CONSUMER_GROUPS, SUBSCRIPTIONS } from "./messaging";
import type { ServiceName } from "./registry";

/**
 * The plumbing tables every service has its own copy of (TABLE_OWNERS.platform). On the shared database
 * they hold every service's rows side by side; these SQL conditions select one service's rows. Row-level
 * security uses them (deploy/postgres/service-roles.sql), and tools/database-move.mts copies exactly these
 * rows when a service moves to its own database. Tables not listed (rate limits, the mail quota, the AI
 * request lock) are shared state with no owner per row: each database starts its own.
 */
const sql = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** Consumer groups (and their retry groups) a service runs: its rows in event_processed and event_parked_keys. */
export const consumerGroupsOf = (service: ServiceName): string[] =>
  CONSUMER_GROUPS.filter((group) => SUBSCRIPTIONS[group].owner === service).flatMap((group) => [group, `${group}.retry`]);

const inGroups = (service: ServiceName) => `consumer = ANY (ARRAY[${consumerGroupsOf(service).map(sql).join(", ") || "''"}]::text[])`;

export const PLATFORM_SLICES: Readonly<Record<string, (service: ServiceName) => string>> = {
  event_outbox: (service) => `producer = ${sql(service)}`,
  erased_subjects: (service) => `service = ${sql(service)}`,
  storage_deletions: (service) => `service = ${sql(service)}`,
  event_processed: inGroups,
  event_parked_keys: inGroups,
};

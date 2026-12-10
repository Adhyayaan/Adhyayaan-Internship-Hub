import { integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Platform content the server reads at startup: the course catalogue, question banks,
 * learning-profile text and the original Course 01 study chapters. One JSON document per
 * (kind, key); the server validates each document's shape when it loads.
 */
export const contentDocuments = pgTable("content_documents", {
  kind: text("kind").notNull(),
  key: text("key").notNull(),
  position: integer("position").notNull().default(0),
  body: jsonb("body").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.kind, table.key] })]);

/** Images used by study books. Bytes live in storage; this row says where and what they are. */
export const contentAssets = pgTable("content_assets", {
  name: text("name").primaryKey(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  storageKey: text("storage_key").notNull(),
  sha256: text("sha256").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ContentDocument = typeof contentDocuments.$inferSelect;

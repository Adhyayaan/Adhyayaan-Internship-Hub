// Export your models here. Add one export per file
// export * from "./posts";
//
// Each model/table should ideally be split into different files.
// Each model/table should define a Drizzle table, insert schema, and types:
//
//   import { pgTable, text, serial } from "drizzle-orm/pg-core";
//   import { createInsertSchema } from "drizzle-zod";
//   import { z } from "zod/v4";
//
//   export const postsTable = pgTable("posts", {
//     id: serial("id").primaryKey(),
//     title: text("title").notNull(),
//   });
//
//   export const insertPostSchema = createInsertSchema(postsTable).omit({ id: true });
//   export type InsertPost = z.infer<typeof insertPostSchema>;
//   export type Post = typeof postsTable.$inferSelect;

export * from "./learning";
export * from "./guides";
export * from "./practice";
export * from "./games";
export * from "./conversations";
export * from "./messages";
export * from "./study";
export * from "./study-books";
export * from "./assessment";
export * from "./admin-audit";
export * from "./mentorship";
export * from "./support-groups";
export * from "./projects";
export * from "./portfolio-files";
export * from "./jobhunt";
export * from "./notifications";
export * from "./learning-profile";
export * from "./content";
export * from "./reels";
export * from "./platform";
export * from "./profile";
export * from "./directories";
export * from "./erasure";
export * from "./references";

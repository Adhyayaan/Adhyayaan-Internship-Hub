import { pgTable, text, timestamp, integer, index } from "drizzle-orm/pg-core";

/** One finished game. Scores come from the player's own device: show them only to that player, never as a ranking. */
export const gameResults = pgTable("learning_game_results", {
  /** Made by the client, so a retried save is stored once. */
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  game: text("game").notNull(),
  difficulty: text("difficulty").notNull(),
  mode: text("mode"),
  outcome: text("outcome"),
  score: integer("score"),
  accuracy: integer("accuracy"),
  durationSeconds: integer("duration_seconds").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("learning_game_results_user_created").on(t.userId, t.createdAt)]);

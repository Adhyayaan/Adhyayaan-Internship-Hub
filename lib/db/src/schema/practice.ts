import { pgTable, text, timestamp, integer, jsonb, index } from "drizzle-orm/pg-core";

export type PracticeQuestion = {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  concept: string;
  cognitiveLevel: "understand" | "apply" | "analyze";
  /** The course module the question was written for. Missing on questions written before modules were assigned. */
  module?: string;
};
export const practiceAttempts = pgTable("learning_practice_attempts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  courseId: text("course_id").notNull(),
  difficulty: integer("difficulty").notNull(),
  language: text("language").notNull(),
  adaptationReason: text("adaptation_reason").notNull(),
  questions: jsonb("questions").$type<PracticeQuestion[]>().notNull(),
  answers: jsonb("answers").$type<{ questionId: string; selectedIndex: number }[]>(),
  score: integer("score"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
}, (t) => [index("learning_practice_attempts_user_created").on(t.userId, t.createdAt)]);

import { bigint, boolean, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/*
 * Read-only copies of other services' data, one table per consuming service so each stays in its own
 * database (docs/service-design.md, "Projections"). Kafka consumers fill them from full-state events
 * (learner.changed, enrollment.changed, guide.profile_changed), applying a row only when its version is
 * newer, so a snapshot backfill and the event stream converge in any order. Never used to authorize:
 * access decisions ask the owner live over gRPC.
 */

const learnerDirectory = (service: string) => pgTable(`${service}_learner_directory`, {
  id: text("id").primaryKey(),
  name: text("name").notNull().default(""),
  email: text("email").notNull().default(""),
  college: text("college").notNull().default(""),
  discipline: text("discipline").notNull().default(""),
  role: text("role").notNull().default("student"),
  assessmentCompletedAt: timestamp("assessment_completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  /** The learner's account was erased: the row keeps only the id so late events cannot recreate it. */
  erased: boolean("erased").notNull().default(false),
  version: bigint("version", { mode: "number" }).notNull(),
}, (t) => [index(`${service}_learner_directory_role`).on(t.role)]);

const enrollmentDirectory = (service: string) => pgTable(`${service}_enrollment_directory`, {
  id: text("id").primaryKey(),
  learnerId: text("learner_id").notNull(),
  courseId: text("course_id").notNull(),
  guideId: text("guide_id"),
  status: text("status").notNull(),
  hours: integer("hours").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  deleted: boolean("deleted").notNull().default(false),
  version: bigint("version", { mode: "number" }).notNull(),
}, (t) => [index(`${service}_enrollment_directory_learner`).on(t.learnerId), index(`${service}_enrollment_directory_guide`).on(t.guideId)]);

export const profileLearnerDirectory = learnerDirectory("profile");
export const profileEnrollmentDirectory = enrollmentDirectory("profile");
export const identityEnrollmentDirectory = enrollmentDirectory("identity");
export const learningLearnerDirectory = learnerDirectory("learning");
export const communicationLearnerDirectory = learnerDirectory("communication");
export const communicationEnrollmentDirectory = enrollmentDirectory("communication");
export const projectsLearnerDirectory = learnerDirectory("projects");
export const projectsEnrollmentDirectory = enrollmentDirectory("projects");

export type LearnerDirectoryTable = typeof profileLearnerDirectory;
export type EnrollmentDirectoryTable = typeof profileEnrollmentDirectory;

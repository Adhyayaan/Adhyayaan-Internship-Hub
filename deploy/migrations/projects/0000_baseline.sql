CREATE TABLE "ai_active_requests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "erased_subjects" (
	"service" text NOT NULL,
	"learner_id" text NOT NULL,
	"request_id" text NOT NULL,
	"erased_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "erased_subjects_service_learner_id_pk" PRIMARY KEY("service","learner_id")
);
--> statement-breakpoint
CREATE TABLE "event_outbox" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"producer" text NOT NULL,
	"type" text NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"learner_id" text,
	"partition_key" text DEFAULT '' NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"traceparent" text DEFAULT '' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "event_outbox_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "event_parked_keys" (
	"consumer" text NOT NULL,
	"partition_key" text NOT NULL,
	"state" text NOT NULL,
	"pending" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_parked_keys_consumer_partition_key_pk" PRIMARY KEY("consumer","partition_key")
);
--> statement-breakpoint
CREATE TABLE "event_processed" (
	"consumer" text NOT NULL,
	"event_id" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_processed_consumer_event_id_pk" PRIMARY KEY("consumer","event_id")
);
--> statement-breakpoint
CREATE TABLE "learning_guide_project_assignments" (
	"id" text PRIMARY KEY NOT NULL,
	"guide_id" text NOT NULL,
	"course_id" text NOT NULL,
	"title" text NOT NULL,
	"instructions" text NOT NULL,
	"rubric" text NOT NULL,
	"due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_guide_project_submission_files" (
	"id" text PRIMARY KEY NOT NULL,
	"submission_id" text NOT NULL,
	"object_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_guide_project_submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"target_id" text NOT NULL,
	"version" integer NOT NULL,
	"reflection" text DEFAULT '' NOT NULL,
	"project_url" text DEFAULT '' NOT NULL,
	"evaluation_status" text DEFAULT 'pending' NOT NULL,
	"evaluation" jsonb,
	"evaluation_started_at" timestamp with time zone,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"evaluated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "learning_guide_project_targets" (
	"id" text PRIMARY KEY NOT NULL,
	"assignment_id" text NOT NULL,
	"enrollment_id" text NOT NULL,
	"user_id" text NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail_quota_days" (
	"day" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects_enrollment_directory" (
	"id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"course_id" text NOT NULL,
	"guide_id" text,
	"status" text NOT NULL,
	"hours" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"version" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects_learner_directory" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"college" text DEFAULT '' NOT NULL,
	"discipline" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'student' NOT NULL,
	"assessment_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"erased" boolean DEFAULT false NOT NULL,
	"version" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"hits" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storage_deletions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"service" text NOT NULL,
	"store" text NOT NULL,
	"object_path" text NOT NULL,
	"reason" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "learning_guide_project_submission_files" ADD CONSTRAINT "learning_guide_project_submission_files_submission_id_learning_guide_project_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."learning_guide_project_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_guide_project_submissions" ADD CONSTRAINT "learning_guide_project_submissions_target_id_learning_guide_project_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."learning_guide_project_targets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_guide_project_targets" ADD CONSTRAINT "learning_guide_project_targets_assignment_id_learning_guide_project_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."learning_guide_project_assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_outbox_occurred" ON "event_outbox" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "event_outbox_unpublished" ON "event_outbox" USING btree ("producer","id") WHERE "event_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "event_processed_at" ON "event_processed" USING btree ("processed_at");--> statement-breakpoint
CREATE INDEX "learning_guide_project_assignments_guide_created" ON "learning_guide_project_assignments" USING btree ("guide_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_guide_project_assignments_course" ON "learning_guide_project_assignments" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_guide_project_submission_files_object_path" ON "learning_guide_project_submission_files" USING btree ("object_path");--> statement-breakpoint
CREATE INDEX "learning_guide_project_submission_files_submission" ON "learning_guide_project_submission_files" USING btree ("submission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_guide_project_submissions_target_version" ON "learning_guide_project_submissions" USING btree ("target_id","version");--> statement-breakpoint
CREATE INDEX "learning_guide_project_submissions_target_submitted" ON "learning_guide_project_submissions" USING btree ("target_id","submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_guide_project_targets_assignment_enrollment" ON "learning_guide_project_targets" USING btree ("assignment_id","enrollment_id");--> statement-breakpoint
CREATE INDEX "learning_guide_project_targets_student" ON "learning_guide_project_targets" USING btree ("user_id","assigned_at");--> statement-breakpoint
CREATE INDEX "learning_guide_project_targets_assignment" ON "learning_guide_project_targets" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "projects_enrollment_directory_learner" ON "projects_enrollment_directory" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "projects_enrollment_directory_guide" ON "projects_enrollment_directory" USING btree ("guide_id");--> statement-breakpoint
CREATE INDEX "projects_learner_directory_role" ON "projects_learner_directory" USING btree ("role");--> statement-breakpoint
CREATE INDEX "service_rate_limits_reset" ON "service_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "storage_deletions_pending" ON "storage_deletions" USING btree ("service","id") WHERE "storage_deletions"."deleted_at" is null;
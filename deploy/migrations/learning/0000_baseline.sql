CREATE TABLE "learning_admin_report_access" (
	"id" text PRIMARY KEY NOT NULL,
	"admin_id" text,
	"learner_id" text,
	"report_id" text,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_active_requests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_assessment_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"version" integer NOT NULL,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"report" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "learning_enrollment_portfolio_files" (
	"id" text PRIMARY KEY NOT NULL,
	"enrollment_id" text NOT NULL,
	"user_id" text NOT NULL,
	"object_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_enrollments" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"course_id" text NOT NULL,
	"hours" integer NOT NULL,
	"completed_modules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"project_url" text DEFAULT '' NOT NULL,
	"reflection" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"guide_id" text,
	"mentorship_guide_assigned_at" timestamp with time zone,
	"mentorship_key_epoch" text DEFAULT 'initial' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 0 NOT NULL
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
CREATE TABLE "learning_guide_report_access" (
	"id" text PRIMARY KEY NOT NULL,
	"guide_id" text,
	"learner_id" text,
	"report_id" text,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_internship_guides" (
	"user_id" text PRIMARY KEY NOT NULL,
	"supported_course_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"available_for_assignments" boolean DEFAULT true NOT NULL,
	"last_assigned_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_learner_directory" (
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
CREATE TABLE "mail_quota_days" (
	"day" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_practice_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"course_id" text NOT NULL,
	"difficulty" integer NOT NULL,
	"language" text NOT NULL,
	"adaptation_reason" text NOT NULL,
	"questions" jsonb NOT NULL,
	"answers" jsonb,
	"score" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone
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
CREATE TABLE "learning_study_progress" (
	"user_id" text NOT NULL,
	"course_id" text NOT NULL,
	"lesson_id" text NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"bookmarked" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_study_progress_user_id_course_id_lesson_id_pk" PRIMARY KEY("user_id","course_id","lesson_id")
);
--> statement-breakpoint
CREATE TABLE "learning_study_teaching" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"course_id" text NOT NULL,
	"module_id" text NOT NULL,
	"level" text NOT NULL,
	"answer" text NOT NULL,
	"feedback" text NOT NULL,
	"verdict" text NOT NULL,
	"next_level" text NOT NULL,
	"next_prompt" text NOT NULL,
	"revisit" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_work_log_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"log_id" text NOT NULL,
	"author_id" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_work_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"enrollment_id" text NOT NULL,
	"date" date NOT NULL,
	"hours" double precision NOT NULL,
	"activity" text NOT NULL,
	"learning" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learning_admin_report_access" ADD CONSTRAINT "learning_admin_report_access_report_id_learning_assessment_attempts_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."learning_assessment_attempts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_enrollment_portfolio_files" ADD CONSTRAINT "learning_enrollment_portfolio_files_enrollment_id_learning_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."learning_enrollments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_guide_report_access" ADD CONSTRAINT "learning_guide_report_access_report_id_learning_assessment_attempts_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."learning_assessment_attempts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_work_log_notes" ADD CONSTRAINT "learning_work_log_notes_log_id_learning_work_logs_id_fk" FOREIGN KEY ("log_id") REFERENCES "public"."learning_work_logs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_work_logs" ADD CONSTRAINT "learning_work_logs_enrollment_id_learning_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."learning_enrollments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_assessment_open_draft" ON "learning_assessment_attempts" USING btree ("user_id") WHERE "learning_assessment_attempts"."completed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "learning_assessment_history" ON "learning_assessment_attempts" USING btree ("user_id","completed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_enrollment_portfolio_files_object_path" ON "learning_enrollment_portfolio_files" USING btree ("object_path");--> statement-breakpoint
CREATE INDEX "learning_enrollment_portfolio_files_enrollment" ON "learning_enrollment_portfolio_files" USING btree ("enrollment_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_enrollment_portfolio_files_user" ON "learning_enrollment_portfolio_files" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_enrollment_user_course" ON "learning_enrollments" USING btree ("user_id","course_id");--> statement-breakpoint
CREATE INDEX "learning_enrollment_guide" ON "learning_enrollments" USING btree ("guide_id");--> statement-breakpoint
CREATE INDEX "event_outbox_occurred" ON "event_outbox" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "event_outbox_unpublished" ON "event_outbox" USING btree ("producer","id") WHERE "event_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "event_processed_at" ON "event_processed" USING btree ("processed_at");--> statement-breakpoint
CREATE INDEX "learning_learner_directory_role" ON "learning_learner_directory" USING btree ("role");--> statement-breakpoint
CREATE INDEX "service_rate_limits_reset" ON "service_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "storage_deletions_pending" ON "storage_deletions" USING btree ("service","id") WHERE "storage_deletions"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "learning_work_log_notes_log_created" ON "learning_work_log_notes" USING btree ("log_id","created_at");
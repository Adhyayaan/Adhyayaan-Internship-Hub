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
CREATE TABLE "learning_profile_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"bank_version" integer NOT NULL,
	"sitting" smallint NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"item_order" jsonb NOT NULL,
	"responses" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"result" jsonb,
	"quality" jsonb
);
--> statement-breakpoint
CREATE TABLE "learning_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"bank_version" integer NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"consent_version" text,
	"consented_at" timestamp with time zone,
	"context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"scales" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"interests" jsonb,
	"reasoning" jsonb,
	"scenarios" jsonb,
	"feedback" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ai_profile" jsonb,
	"guide_summary" jsonb,
	"quality" text,
	"core_completed_at" timestamp with time zone,
	"full_completed_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail_quota_days" (
	"day" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_access_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"viewer_id" text,
	"learner_id" text,
	"viewer_role" text NOT NULL,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_activity" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"learner_id" text NOT NULL,
	"type" text NOT NULL,
	"source" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "profile_activity_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "profile_consents" (
	"learner_id" text NOT NULL,
	"purpose" text NOT NULL,
	"granted" boolean NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profile_consents_learner_id_purpose_pk" PRIMARY KEY("learner_id","purpose")
);
--> statement-breakpoint
CREATE TABLE "profile_details" (
	"learner_id" text PRIMARY KEY NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"college" text DEFAULT '' NOT NULL,
	"discipline" text DEFAULT '' NOT NULL,
	"life_stage" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'student' NOT NULL,
	"language" text DEFAULT '' NOT NULL,
	"study_window" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_enrollment_directory" (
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
CREATE TABLE "profile_learner_directory" (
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
CREATE TABLE "profile_signals" (
	"learner_id" text PRIMARY KEY NOT NULL,
	"signals" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"computed_at" timestamp with time zone,
	"dirty_since" timestamp with time zone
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
CREATE INDEX "event_outbox_occurred" ON "event_outbox" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "event_outbox_unpublished" ON "event_outbox" USING btree ("producer","id") WHERE "event_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "event_processed_at" ON "event_processed" USING btree ("processed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_profile_open_attempt" ON "learning_profile_attempts" USING btree ("user_id","sitting") WHERE "learning_profile_attempts"."completed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "learning_profile_attempt_history" ON "learning_profile_attempts" USING btree ("user_id","completed_at");--> statement-breakpoint
CREATE INDEX "profile_access_audit_learner" ON "profile_access_audit" USING btree ("learner_id","viewed_at");--> statement-breakpoint
CREATE INDEX "profile_activity_learner_time" ON "profile_activity" USING btree ("learner_id","occurred_at");--> statement-breakpoint
CREATE INDEX "profile_enrollment_directory_learner" ON "profile_enrollment_directory" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "profile_enrollment_directory_guide" ON "profile_enrollment_directory" USING btree ("guide_id");--> statement-breakpoint
CREATE INDEX "profile_learner_directory_role" ON "profile_learner_directory" USING btree ("role");--> statement-breakpoint
CREATE INDEX "profile_signals_dirty" ON "profile_signals" USING btree ("dirty_since");--> statement-breakpoint
CREATE INDEX "service_rate_limits_reset" ON "service_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "storage_deletions_pending" ON "storage_deletions" USING btree ("service","id") WHERE "storage_deletions"."deleted_at" is null;
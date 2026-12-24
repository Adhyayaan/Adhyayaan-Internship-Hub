CREATE TABLE "ai_active_requests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_assets" (
	"name" text PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_documents" (
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"body" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_documents_kind_key_pk" PRIMARY KEY("kind","key")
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
CREATE TABLE "mail_quota_days" (
	"day" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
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
CREATE TABLE "learning_study_book_editions" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"guide_id" text,
	"created_by" text,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"presentation" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "learning_study_book_locales" (
	"edition_id" text NOT NULL,
	"language_code" text NOT NULL,
	"title" text NOT NULL,
	"introduction" text NOT NULL,
	"editorial_note" text NOT NULL,
	"modules" jsonb NOT NULL,
	"front_matter" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_study_book_locales_edition_id_language_code_pk" PRIMARY KEY("edition_id","language_code")
);
--> statement-breakpoint
ALTER TABLE "learning_study_book_locales" ADD CONSTRAINT "learning_study_book_locales_edition_id_learning_study_book_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."learning_study_book_editions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_outbox_occurred" ON "event_outbox" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "event_outbox_unpublished" ON "event_outbox" USING btree ("producer","id") WHERE "event_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "event_processed_at" ON "event_processed" USING btree ("processed_at");--> statement-breakpoint
CREATE INDEX "service_rate_limits_reset" ON "service_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "storage_deletions_pending" ON "storage_deletions" USING btree ("service","id") WHERE "storage_deletions"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "learning_study_book_editions_course" ON "learning_study_book_editions" USING btree ("course_id","status");--> statement-breakpoint
CREATE INDEX "learning_study_book_editions_guide_course" ON "learning_study_book_editions" USING btree ("guide_id","course_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_study_book_editions_shared_published" ON "learning_study_book_editions" USING btree ("course_id") WHERE "learning_study_book_editions"."guide_id" is null and "learning_study_book_editions"."status" = 'published';--> statement-breakpoint
CREATE UNIQUE INDEX "learning_study_book_editions_guide_published" ON "learning_study_book_editions" USING btree ("course_id","guide_id") WHERE "learning_study_book_editions"."guide_id" is not null and "learning_study_book_editions"."status" = 'published';--> statement-breakpoint
CREATE UNIQUE INDEX "learning_study_book_editions_shared_version" ON "learning_study_book_editions" USING btree ("course_id","version") WHERE "learning_study_book_editions"."guide_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_study_book_editions_guide_version" ON "learning_study_book_editions" USING btree ("course_id","guide_id","version") WHERE "learning_study_book_editions"."guide_id" is not null;--> statement-breakpoint
CREATE INDEX "learning_study_book_locales_language" ON "learning_study_book_locales" USING btree ("language_code");
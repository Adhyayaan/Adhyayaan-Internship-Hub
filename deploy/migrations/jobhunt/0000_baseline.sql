CREATE TABLE "ai_active_requests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_application_status_history" (
	"id" text PRIMARY KEY NOT NULL,
	"application_id" text NOT NULL,
	"previous_status" text,
	"new_status" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_applications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"job_id" text NOT NULL,
	"status" text DEFAULT 'interested' NOT NULL,
	"application_date" date,
	"reference_number" text,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_career_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"government_levels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sectors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"preferred_states" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"job_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"career_domains" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exam_languages" jsonb DEFAULT '["English"]'::jsonb NOT NULL,
	"daily_study_minutes" integer,
	"notifications_enabled" boolean DEFAULT false NOT NULL,
	"weekly_digest_email" boolean DEFAULT false NOT NULL,
	"digest_sent_week" text,
	"digest_claimed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_career_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"date_of_birth" date,
	"nationality" text,
	"residence_state" text,
	"district" text,
	"domicile_state" text,
	"gender" text,
	"marital_status" text,
	"social_category" text,
	"pwbd" boolean,
	"disabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"disability_percent" integer,
	"ex_serviceman" boolean,
	"government_employee" text,
	"languages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"experience_years" double precision,
	"experience_areas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_qualifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"level" text NOT NULL,
	"title" text NOT NULL,
	"institution" text,
	"board_university" text,
	"stream" text,
	"specialisation" text,
	"subjects" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL,
	"passing_year" integer,
	"completion_date" date,
	"expected_completion_date" date,
	"percentage" double precision,
	"cgpa" double precision,
	"cgpa_scale" double precision,
	"recognized" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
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
CREATE TABLE "jobhunt_examinations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"authority" text NOT NULL,
	"cycle" text,
	"stages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mode" text,
	"duration_minutes" integer,
	"total_marks" double precision,
	"question_count" integer,
	"negative_marking" text,
	"languages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"official_syllabus_url" text,
	"version" text DEFAULT '1' NOT NULL,
	"last_verified_at" timestamp with time zone,
	"verification_state" text DEFAULT 'pending' NOT NULL,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_notice_readings" (
	"notice_id" text PRIMARY KEY NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"document_url" text,
	"document_hash" text,
	"model" text,
	"kind" text,
	"confidence" text,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"error" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_notice_syllabi" (
	"notice_id" text PRIMARY KEY NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"source" text,
	"exam_name" text,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"document_url" text,
	"model" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"locked_until" timestamp with time zone,
	"prepared_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_notices" (
	"id" text PRIMARY KEY NOT NULL,
	"created_by" text,
	"reviewed_by" text,
	"source_id" text,
	"source_fingerprint" text,
	"last_seen_at" timestamp with time zone,
	"official_number" text,
	"title" text NOT NULL,
	"authority" text NOT NULL,
	"department" text,
	"government_level" text NOT NULL,
	"state" text,
	"sector" text NOT NULL,
	"published_at" date,
	"open_date" date,
	"close_date" date,
	"application_fee" double precision,
	"official_notice_url" text NOT NULL,
	"application_url" text,
	"lifecycle" text DEFAULT 'unknown' NOT NULL,
	"verification_state" text DEFAULT 'pending' NOT NULL,
	"verification_note" text DEFAULT '' NOT NULL,
	"last_verified_at" timestamp with time zone,
	"version" text DEFAULT '1' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_posts" (
	"id" text PRIMARY KEY NOT NULL,
	"notice_id" text NOT NULL,
	"exam_id" text,
	"title" text NOT NULL,
	"post_code" text,
	"vacancies" integer,
	"employment_type" text DEFAULT 'permanent' NOT NULL,
	"pay_range" text,
	"locations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"categories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required_qualification_levels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required_subjects" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"qualification_summary" text DEFAULT '' NOT NULL,
	"minimum_percentage" double precision,
	"allows_pursuing" boolean DEFAULT false NOT NULL,
	"minimum_age" integer,
	"maximum_age" integer,
	"age_cutoff_date" date,
	"selection_stages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"eligibility_rules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"authority" text NOT NULL,
	"government_level" text NOT NULL,
	"state" text,
	"source_url" text NOT NULL,
	"source_type" text DEFAULT 'html' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"poll_interval_minutes" integer DEFAULT 360 NOT NULL,
	"next_fetch_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"last_fetched_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_http_status" integer,
	"last_indexed_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobhunt_sources_source_url_unique" UNIQUE("source_url")
);
--> statement-breakpoint
CREATE TABLE "mail_quota_days" (
	"day" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobhunt_saved_jobs" (
	"user_id" text NOT NULL,
	"job_id" text NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobhunt_saved_jobs_user_id_job_id_pk" PRIMARY KEY("user_id","job_id")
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
ALTER TABLE "jobhunt_application_status_history" ADD CONSTRAINT "jobhunt_application_status_history_application_id_jobhunt_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."jobhunt_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobhunt_applications" ADD CONSTRAINT "jobhunt_applications_job_id_jobhunt_posts_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobhunt_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobhunt_notice_readings" ADD CONSTRAINT "jobhunt_notice_readings_notice_id_jobhunt_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."jobhunt_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobhunt_notice_syllabi" ADD CONSTRAINT "jobhunt_notice_syllabi_notice_id_jobhunt_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."jobhunt_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobhunt_notices" ADD CONSTRAINT "jobhunt_notices_source_id_jobhunt_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."jobhunt_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobhunt_posts" ADD CONSTRAINT "jobhunt_posts_notice_id_jobhunt_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."jobhunt_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobhunt_posts" ADD CONSTRAINT "jobhunt_posts_exam_id_jobhunt_examinations_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."jobhunt_examinations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobhunt_saved_jobs" ADD CONSTRAINT "jobhunt_saved_jobs_job_id_jobhunt_posts_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobhunt_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobhunt_application_status_history_application" ON "jobhunt_application_status_history" USING btree ("application_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jobhunt_applications_user_post" ON "jobhunt_applications" USING btree ("user_id","job_id");--> statement-breakpoint
CREATE INDEX "jobhunt_applications_user_status" ON "jobhunt_applications" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "jobhunt_qualifications_user" ON "jobhunt_qualifications" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "event_outbox_occurred" ON "event_outbox" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "event_outbox_unpublished" ON "event_outbox" USING btree ("producer","id") WHERE "event_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "event_processed_at" ON "event_processed" USING btree ("processed_at");--> statement-breakpoint
CREATE INDEX "jobhunt_notice_readings_due" ON "jobhunt_notice_readings" USING btree ("state","next_attempt_at");--> statement-breakpoint
CREATE INDEX "jobhunt_notices_public_listing" ON "jobhunt_notices" USING btree ("verification_state","lifecycle","close_date");--> statement-breakpoint
CREATE INDEX "jobhunt_notices_source" ON "jobhunt_notices" USING btree ("source_id","last_seen_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jobhunt_notices_source_fingerprint" ON "jobhunt_notices" USING btree ("source_id","source_fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "jobhunt_notices_official_number" ON "jobhunt_notices" USING btree ("authority","official_number");--> statement-breakpoint
CREATE INDEX "jobhunt_posts_notice" ON "jobhunt_posts" USING btree ("notice_id");--> statement-breakpoint
CREATE INDEX "jobhunt_posts_exam" ON "jobhunt_posts" USING btree ("exam_id");--> statement-breakpoint
CREATE INDEX "jobhunt_sources_due" ON "jobhunt_sources" USING btree ("enabled","next_fetch_at");--> statement-breakpoint
CREATE INDEX "jobhunt_sources_state" ON "jobhunt_sources" USING btree ("state","enabled");--> statement-breakpoint
CREATE INDEX "jobhunt_saved_jobs_user_date" ON "jobhunt_saved_jobs" USING btree ("user_id","saved_at");--> statement-breakpoint
CREATE INDEX "service_rate_limits_reset" ON "service_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "storage_deletions_pending" ON "storage_deletions" USING btree ("service","id") WHERE "storage_deletions"."deleted_at" is null;
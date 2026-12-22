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
CREATE TABLE "identity_enrollment_directory" (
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
CREATE TABLE "identity_erasure_completions" (
	"request_id" text NOT NULL,
	"service" text NOT NULL,
	"rows_deleted" bigint DEFAULT 0 NOT NULL,
	"rows_anonymised" bigint DEFAULT 0 NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "identity_erasure_completions_request_id_service_pk" PRIMARY KEY("request_id","service")
);
--> statement-breakpoint
CREATE TABLE "identity_erasure_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"requested_by" text NOT NULL,
	"reason" text NOT NULL,
	"services" jsonb NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "learner_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"assessment_skipped_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "learners" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"college" text DEFAULT '' NOT NULL,
	"discipline" text DEFAULT '' NOT NULL,
	"life_stage" text DEFAULT '' NOT NULL,
	"assessment_required" boolean DEFAULT false NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"assessment_completed_at" timestamp with time zone,
	"role" text DEFAULT 'student' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"erased_at" timestamp with time zone,
	CONSTRAINT "learners_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "mail_quota_days" (
	"day" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_user_id" text NOT NULL,
	"email" text NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"access_token_encrypted" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_encrypted" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"requested_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "service_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"hits" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signup_codes" (
	"email" text PRIMARY KEY NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"send_count" integer DEFAULT 0 NOT NULL,
	"window_started_at" timestamp with time zone NOT NULL,
	"last_sent_at" timestamp with time zone NOT NULL,
	"requested_ip" text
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
CREATE TABLE "learning_superadmin_guide_password_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text,
	"target_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_superadmin_role_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text,
	"target_id" text,
	"previous_role" text NOT NULL,
	"new_role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learner_sessions" ADD CONSTRAINT "learner_sessions_user_id_learners_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_user_id_learners_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_learners_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_superadmin_guide_password_audit" ADD CONSTRAINT "learning_superadmin_guide_password_audit_actor_id_learners_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."learners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_superadmin_guide_password_audit" ADD CONSTRAINT "learning_superadmin_guide_password_audit_target_id_learners_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."learners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_superadmin_role_audit" ADD CONSTRAINT "learning_superadmin_role_audit_actor_id_learners_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."learners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_superadmin_role_audit" ADD CONSTRAINT "learning_superadmin_role_audit_target_id_learners_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."learners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_outbox_occurred" ON "event_outbox" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "event_outbox_unpublished" ON "event_outbox" USING btree ("producer","id") WHERE "event_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "event_processed_at" ON "event_processed" USING btree ("processed_at");--> statement-breakpoint
CREATE INDEX "identity_enrollment_directory_learner" ON "identity_enrollment_directory" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "identity_enrollment_directory_guide" ON "identity_enrollment_directory" USING btree ("guide_id");--> statement-breakpoint
CREATE INDEX "identity_erasure_requests_learner" ON "identity_erasure_requests" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "identity_erasure_requests_open" ON "identity_erasure_requests" USING btree ("requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_account_provider_user" ON "oauth_accounts" USING btree ("provider","provider_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_account_user_provider" ON "oauth_accounts" USING btree ("user_id","provider");--> statement-breakpoint
CREATE INDEX "password_reset_tokens_user" ON "password_reset_tokens" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "service_rate_limits_reset" ON "service_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "storage_deletions_pending" ON "storage_deletions" USING btree ("service","id") WHERE "storage_deletions"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "learning_superadmin_guide_password_audit_created_at" ON "learning_superadmin_guide_password_audit" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "learning_superadmin_role_audit_created_at" ON "learning_superadmin_role_audit" USING btree ("created_at");
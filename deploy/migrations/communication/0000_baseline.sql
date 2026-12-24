CREATE TABLE "ai_active_requests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "communication_enrollment_directory" (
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
CREATE TABLE "communication_learner_directory" (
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
CREATE TABLE "communication_mentorship_rooms" (
	"enrollment_id" text PRIMARY KEY NOT NULL,
	"learner_id" text NOT NULL,
	"guide_id" text,
	"guide_since" timestamp with time zone,
	"key_epoch" text NOT NULL,
	"enrollment_version" bigint DEFAULT 0 NOT NULL,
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
CREATE TABLE "mail_quota_days" (
	"day" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_attachments" (
	"id" text PRIMARY KEY NOT NULL,
	"message_id" text NOT NULL,
	"object_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"encrypted" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_chat_devices" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"public_key" text NOT NULL,
	"signing_public_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_key_backups" (
	"enrollment_id" text NOT NULL,
	"user_id" text NOT NULL,
	"thread_key_id" text NOT NULL,
	"recipient_key_id" text NOT NULL,
	"iv" text NOT NULL,
	"wrapped_key" text NOT NULL,
	CONSTRAINT "learning_mentorship_key_backups_enrollment_id_user_id_thread_key_id_pk" PRIMARY KEY("enrollment_id","user_id","thread_key_id")
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_message_reactions" (
	"message_id" text NOT NULL,
	"user_id" text NOT NULL,
	"reaction" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_mentorship_message_reactions_message_id_user_id_reaction_pk" PRIMARY KEY("message_id","user_id","reaction")
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"enrollment_id" text NOT NULL,
	"sender_id" text NOT NULL,
	"sender_role" text NOT NULL,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"meeting_url" text,
	"meeting_starts_at" timestamp with time zone,
	"meeting_agenda" text DEFAULT '' NOT NULL,
	"reply_to_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"ciphertext" text,
	"encryption_version" integer
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_notification_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"browser_notifications_enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_questions" (
	"message_id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_thread_keys" (
	"enrollment_id" text NOT NULL,
	"user_id" text NOT NULL,
	"thread_key_id" text NOT NULL,
	"recipient_key_id" text NOT NULL,
	"ephemeral_public_key" text NOT NULL,
	"iv" text NOT NULL,
	"wrapped_key" text NOT NULL,
	"wrapped_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_mentorship_thread_keys_enrollment_id_user_id_pk" PRIMARY KEY("enrollment_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "learning_mentorship_thread_reads" (
	"enrollment_id" text NOT NULL,
	"user_id" text NOT NULL,
	"last_read_at" timestamp with time zone,
	"last_read_message_id" text,
	CONSTRAINT "learning_mentorship_thread_reads_enrollment_id_user_id_pk" PRIMARY KEY("enrollment_id","user_id")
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
CREATE TABLE "learning_support_group_attachments" (
	"id" text PRIMARY KEY NOT NULL,
	"message_id" text NOT NULL,
	"object_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_support_group_members" (
	"group_id" text NOT NULL,
	"enrollment_id" text NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_support_group_members_group_id_user_id_pk" PRIMARY KEY("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "learning_support_group_message_reactions" (
	"message_id" text NOT NULL,
	"user_id" text NOT NULL,
	"reaction" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_support_group_message_reactions_message_id_user_id_reaction_pk" PRIMARY KEY("message_id","user_id","reaction")
);
--> statement-breakpoint
CREATE TABLE "learning_support_group_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"sender_id" text NOT NULL,
	"sender_role" text NOT NULL,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"meeting_url" text,
	"meeting_starts_at" timestamp with time zone,
	"meeting_agenda" text DEFAULT '' NOT NULL,
	"reply_to_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "learning_support_group_questions" (
	"message_id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_support_group_reads" (
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"last_read_at" timestamp with time zone,
	"last_read_message_id" text,
	CONSTRAINT "learning_support_group_reads_group_id_user_id_pk" PRIMARY KEY("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "learning_support_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"guide_id" text NOT NULL,
	"name" text NOT NULL,
	"purpose" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_chat_keys" (
	"user_id" text PRIMARY KEY NOT NULL,
	"key_id" text NOT NULL,
	"public_key" text NOT NULL,
	"encrypted_private_key" text NOT NULL,
	"iv" text NOT NULL,
	"salt" text NOT NULL,
	"iterations" integer NOT NULL,
	"recovery_code_protected" boolean DEFAULT false NOT NULL,
	"replaced_earlier_key" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_notification_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"browser_notifications_enabled" boolean DEFAULT false NOT NULL,
	"log_note_email_enabled" boolean DEFAULT false NOT NULL,
	"log_note_digest_day" text,
	"log_note_digest_claimed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"recipient_id" text NOT NULL,
	"actor_id" text,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"href" text DEFAULT '/notifications' NOT NULL,
	"dedupe_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "learning_mentorship_attachments" ADD CONSTRAINT "learning_mentorship_attachments_message_id_learning_mentorship_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."learning_mentorship_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_mentorship_message_reactions" ADD CONSTRAINT "learning_mentorship_message_reactions_message_id_learning_mentorship_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."learning_mentorship_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_mentorship_messages" ADD CONSTRAINT "learning_mentorship_messages_reply_to_message_id_learning_mentorship_messages_id_fk" FOREIGN KEY ("reply_to_message_id") REFERENCES "public"."learning_mentorship_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_mentorship_questions" ADD CONSTRAINT "learning_mentorship_questions_message_id_learning_mentorship_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."learning_mentorship_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_support_group_attachments" ADD CONSTRAINT "learning_support_group_attachments_message_id_learning_support_group_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."learning_support_group_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_support_group_members" ADD CONSTRAINT "learning_support_group_members_group_id_learning_support_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."learning_support_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_support_group_message_reactions" ADD CONSTRAINT "learning_support_group_message_reactions_message_id_learning_support_group_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."learning_support_group_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_support_group_messages" ADD CONSTRAINT "learning_support_group_messages_group_id_learning_support_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."learning_support_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_support_group_messages" ADD CONSTRAINT "learning_support_group_messages_reply_to_message_id_learning_support_group_messages_id_fk" FOREIGN KEY ("reply_to_message_id") REFERENCES "public"."learning_support_group_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_support_group_questions" ADD CONSTRAINT "learning_support_group_questions_message_id_learning_support_group_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."learning_support_group_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_support_group_reads" ADD CONSTRAINT "learning_support_group_reads_group_id_learning_support_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."learning_support_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "communication_enrollment_directory_learner" ON "communication_enrollment_directory" USING btree ("learner_id");--> statement-breakpoint
CREATE INDEX "communication_enrollment_directory_guide" ON "communication_enrollment_directory" USING btree ("guide_id");--> statement-breakpoint
CREATE INDEX "communication_learner_directory_role" ON "communication_learner_directory" USING btree ("role");--> statement-breakpoint
CREATE INDEX "communication_mentorship_rooms_guide" ON "communication_mentorship_rooms" USING btree ("guide_id");--> statement-breakpoint
CREATE INDEX "event_outbox_occurred" ON "event_outbox" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "event_outbox_unpublished" ON "event_outbox" USING btree ("producer","id") WHERE "event_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "event_processed_at" ON "event_processed" USING btree ("processed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_mentorship_attachments_object_path" ON "learning_mentorship_attachments" USING btree ("object_path");--> statement-breakpoint
CREATE INDEX "learning_mentorship_attachments_message" ON "learning_mentorship_attachments" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "learning_mentorship_chat_devices_user_idx" ON "learning_mentorship_chat_devices" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "learning_mentorship_message_reactions_message" ON "learning_mentorship_message_reactions" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "learning_mentorship_messages_enrollment_created" ON "learning_mentorship_messages" USING btree ("enrollment_id","created_at");--> statement-breakpoint
CREATE INDEX "service_rate_limits_reset" ON "service_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "storage_deletions_pending" ON "storage_deletions" USING btree ("service","id") WHERE "storage_deletions"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_support_group_attachments_object_path" ON "learning_support_group_attachments" USING btree ("object_path");--> statement-breakpoint
CREATE INDEX "learning_support_group_attachments_message" ON "learning_support_group_attachments" USING btree ("message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_support_group_members_enrollment" ON "learning_support_group_members" USING btree ("group_id","enrollment_id");--> statement-breakpoint
CREATE INDEX "learning_support_group_members_user" ON "learning_support_group_members" USING btree ("user_id","group_id");--> statement-breakpoint
CREATE INDEX "learning_support_group_message_reactions_message" ON "learning_support_group_message_reactions" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "learning_support_group_messages_group_created" ON "learning_support_group_messages" USING btree ("group_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_support_groups_guide_course" ON "learning_support_groups" USING btree ("guide_id","course_id");--> statement-breakpoint
CREATE INDEX "user_notifications_recipient_created" ON "user_notifications" USING btree ("recipient_id","created_at");--> statement-breakpoint
CREATE INDEX "user_notifications_recipient_unread" ON "user_notifications" USING btree ("recipient_id","read_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_notifications_recipient_dedupe" ON "user_notifications" USING btree ("recipient_id","dedupe_key");
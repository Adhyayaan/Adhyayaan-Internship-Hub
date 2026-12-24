CREATE TABLE "ai_usage" (
	"event_id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"area" text NOT NULL,
	"service" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ai_usage_occurred" ON "ai_usage" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "ai_usage_user_occurred" ON "ai_usage" USING btree ("user_id","occurred_at");
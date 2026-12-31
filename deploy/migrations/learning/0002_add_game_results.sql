CREATE TABLE "learning_game_results" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"game" text NOT NULL,
	"difficulty" text NOT NULL,
	"mode" text,
	"outcome" text,
	"score" integer,
	"accuracy" integer,
	"duration_seconds" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "learning_game_results_user_created" ON "learning_game_results" USING btree ("user_id","created_at");
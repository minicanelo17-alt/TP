CREATE TABLE "route_searches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"origin_city" text NOT NULL,
	"destination_city" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visitor_presence" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"role" text DEFAULT 'guest' NOT NULL,
	"current_view" text DEFAULT 'search' NOT NULL,
	"device" text DEFAULT 'Браузер' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visitor_presence" ADD CONSTRAINT "visitor_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "route_searches_created_idx" ON "route_searches" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "visitor_presence_last_seen_idx" ON "visitor_presence" USING btree ("last_seen_at");
CREATE TABLE IF NOT EXISTS "carrier_activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"carrier_id" integer NOT NULL,
	"carrier_user_id" uuid,
	"event_type" text NOT NULL,
	"source" text DEFAULT 'catalog',
	"device" text DEFAULT 'desktop',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "carrier_activity_events" ADD CONSTRAINT "carrier_activity_events_carrier_user_id_users_id_fk" FOREIGN KEY ("carrier_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "carrier_activity_carrier_created_idx" ON "carrier_activity_events" USING btree ("carrier_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "carrier_activity_user_created_idx" ON "carrier_activity_events" USING btree ("carrier_user_id","created_at");
CREATE TABLE IF NOT EXISTS "carrier_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"carrier_id" integer NOT NULL,
	"type" text NOT NULL,
	"visitor_hash" text NOT NULL,
	"day" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "carrier_payments" ADD COLUMN IF NOT EXISTS "grant_note" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "carrier_events_unique_idx" ON "carrier_events" USING btree ("carrier_id","type","visitor_hash","day");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "carrier_events_carrier_day_idx" ON "carrier_events" USING btree ("carrier_id","day");

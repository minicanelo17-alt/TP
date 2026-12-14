ALTER TABLE "carrier_orders" ADD COLUMN IF NOT EXISTS "decline_reason" text;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN IF NOT EXISTS "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN IF NOT EXISTS "completed_at" timestamp with time zone;
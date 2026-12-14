ALTER TABLE "carrier_orders" ADD COLUMN "decline_reason" text;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN "completed_at" timestamp with time zone;
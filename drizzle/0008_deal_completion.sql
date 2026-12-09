ALTER TABLE "carrier_orders" ADD COLUMN "carrier_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN "customer_issue_at" timestamp with time zone;
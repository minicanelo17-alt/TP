ALTER TABLE "carrier_payments" ADD COLUMN IF NOT EXISTS "plan" text DEFAULT 'base' NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN IF NOT EXISTS "notify_tenders" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "business_price_kopecks" integer DEFAULT 1499000 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "premium_price_kopecks" integer DEFAULT 2999000 NOT NULL;
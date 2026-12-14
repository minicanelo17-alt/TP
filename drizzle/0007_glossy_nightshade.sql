ALTER TABLE "carrier_order_messages" ADD COLUMN IF NOT EXISTS "offer_purpose" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN IF NOT EXISTS "offer_vat" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN IF NOT EXISTS "attachment_name" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN IF NOT EXISTS "attachment_url" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN IF NOT EXISTS "attachment_mime" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN IF NOT EXISTS "attachment_size" integer;
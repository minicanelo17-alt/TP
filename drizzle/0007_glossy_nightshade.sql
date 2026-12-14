ALTER TABLE "carrier_order_messages" ADD COLUMN "offer_purpose" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN "offer_vat" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN "attachment_name" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN "attachment_url" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN "attachment_mime" text;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD COLUMN "attachment_size" integer;
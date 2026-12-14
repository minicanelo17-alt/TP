CREATE TABLE "order_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" integer NOT NULL,
	"message_id" integer,
	"uploader_role" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"email" text,
	"documents" jsonb NOT NULL,
	"version" text NOT NULL,
	"context" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN "customer_reported_paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN "carrier_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD COLUMN "customer_issue_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "password_reset_codes" ADD COLUMN "reset_token_hash" text;--> statement-breakpoint
ALTER TABLE "order_attachments" ADD CONSTRAINT "order_attachments_order_id_carrier_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."carrier_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_attachments" ADD CONSTRAINT "order_attachments_message_id_carrier_order_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."carrier_order_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_attachments_order_idx" ON "order_attachments" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "user_consents_user_idx" ON "user_consents" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "carrier_orders_customer_idx" ON "carrier_orders" USING btree ("customer_user_id","created_at");
CREATE TABLE "carrier_order_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"sender_role" text NOT NULL,
	"sender_name" text NOT NULL,
	"body" text NOT NULL,
	"offer_amount" integer,
	"offer_payment_url" text,
	"offer_requisites" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "carrier_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"carrier_user_id" uuid,
	"carrier_id" integer NOT NULL,
	"carrier_name" text NOT NULL,
	"customer_user_id" uuid,
	"origin" text NOT NULL,
	"destination" text NOT NULL,
	"trip_date" text NOT NULL,
	"trip_time" text DEFAULT '09:00' NOT NULL,
	"passengers" integer NOT NULL,
	"contact_name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"organization" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_children_trip" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"amount" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "route_tenders" (
	"id" serial PRIMARY KEY NOT NULL,
	"customer_user_id" uuid,
	"origin" text NOT NULL,
	"destination" text NOT NULL,
	"trip_date" text NOT NULL,
	"trip_time" text DEFAULT '09:00' NOT NULL,
	"passengers" integer NOT NULL,
	"is_children_trip" boolean DEFAULT false NOT NULL,
	"target_budget" integer,
	"contact_name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"organization" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tender_offers" (
	"id" serial PRIMARY KEY NOT NULL,
	"tender_id" integer NOT NULL,
	"carrier_user_id" uuid NOT NULL,
	"carrier_name" text NOT NULL,
	"vehicle_proposed" text NOT NULL,
	"price" integer NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "contact_name" text;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "experience_years" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "payment_terms" text;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "direct_payment_url" text;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "payment_requisites" text;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "amenities" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "children_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "gai_notification_support" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "children_equipment" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_profiles" ADD COLUMN "unavailable_dates" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_vehicles" ADD COLUMN "kind" text DEFAULT 'bus' NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_vehicles" ADD COLUMN "photos" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "carrier_order_messages" ADD CONSTRAINT "carrier_order_messages_order_id_carrier_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."carrier_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD CONSTRAINT "carrier_orders_carrier_user_id_users_id_fk" FOREIGN KEY ("carrier_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_orders" ADD CONSTRAINT "carrier_orders_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_tenders" ADD CONSTRAINT "route_tenders_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tender_offers" ADD CONSTRAINT "tender_offers_tender_id_route_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."route_tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tender_offers" ADD CONSTRAINT "tender_offers_carrier_user_id_users_id_fk" FOREIGN KEY ("carrier_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carrier_order_messages_order_idx" ON "carrier_order_messages" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "carrier_orders_carrier_idx" ON "carrier_orders" USING btree ("carrier_user_id","created_at");--> statement-breakpoint
CREATE INDEX "route_tenders_status_idx" ON "route_tenders" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tender_offers_tender_carrier_unique" ON "tender_offers" USING btree ("tender_id","carrier_user_id");
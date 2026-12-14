CREATE TABLE IF NOT EXISTS "mail_settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"provider" text DEFAULT 'smtp' NOT NULL,
	"smtp_host" text,
	"smtp_port" integer DEFAULT 465,
	"smtp_secure" boolean DEFAULT true NOT NULL,
	"smtp_user" text,
	"smtp_password" text,
	"resend_key" text,
	"from_email" text,
	"from_name" text DEFAULT 'TransPort' NOT NULL,
	"preview_mode" boolean DEFAULT false NOT NULL,
	"last_check_at" timestamp with time zone,
	"last_check_status" text,
	"last_check_message" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Carrier } from "@/lib/types";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  role: text("role", { enum: ["customer", "carrier"] }).notNull(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  companyName: text("company_name"),
  inn: text("inn"),
  phone: text("phone"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const passwordResetCodes = pgTable("password_reset_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("password_reset_codes_user_created_idx").on(table.userId, table.createdAt)]);

export const platformSettings = pgTable("platform_settings", {
  id: integer("id").primaryKey(),
  subscriptionPriceKopecks: integer("subscription_price_kopecks").notNull().default(499000),
  promoLimit: integer("promo_limit").notNull().default(10),
  promoMonths: integer("promo_months").notNull().default(3),
  promoEnabled: boolean("promo_enabled").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const carrierPayments = pgTable("carrier_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  providerPaymentId: text("provider_payment_id").unique(),
  confirmationUrl: text("confirmation_url"),
  status: text("status", { enum: ["pending", "succeeded", "canceled"] }).notNull().default("pending"),
  source: text("source", { enum: ["paid", "promo"] }).notNull().default("paid"),
  promoInn: text("promo_inn").unique(),
  periodMonths: integer("period_months").notNull().default(1),
  amountKopecks: integer("amount_kopecks").notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  periodStartsAt: timestamp("period_starts_at", { withTimezone: true }),
  periodEndsAt: timestamp("period_ends_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const carrierProfiles = pgTable("carrier_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  companyName: text("company_name").notNull(),
  inn: text("inn").notNull(),
  ogrn: text("ogrn"),
  licenseNumber: text("license_number").notNull(),
  phone: text("phone").notNull(),
  description: text("description"),
  cities: jsonb("cities").$type<string[]>().notNull().default([]),
  corporateShuttle: boolean("corporate_shuttle").notNull().default(false),
  status: text("status", { enum: ["draft", "pending_review", "approved", "rejected"] }).notNull().default("draft"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const carrierVehicles = pgTable("carrier_vehicles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  model: text("model").notNull(),
  busClass: text("bus_class", { enum: ["medium", "large", "double_decker"] }).notNull().default("medium"),
  seats: integer("seats").notNull(),
  year: integer("year").notNull(),
  pricePerDay: integer("price_per_day").notNull(),
  photoUrl: text("photo_url"),
  amenities: text("amenities"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Общее состояние площадки, которое владелец меняет в кабинете и которое видят все посетители
// (перевозчики, реклама, шапка, реквизиты, подписки, бухгалтерия, обращения). Одна строка id = 'shared'.
export const platformStore = pgTable("platform_store", {
  id: text("id").primaryKey(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogEntries = pgTable("catalog_entries", {
  id: integer("id").primaryKey(),
  data: jsonb("data").$type<Carrier>().notNull(),
  hidden: integer("hidden").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const visitorPresence = pgTable("visitor_presence", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  role: text("role", { enum: ["guest", "customer", "carrier", "owner"] }).notNull().default("guest"),
  currentView: text("current_view").notNull().default("search"),
  device: text("device").notNull().default("Браузер"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("visitor_presence_last_seen_idx").on(table.lastSeenAt)]);

export const routeSearches = pgTable("route_searches", {
  id: uuid("id").primaryKey().defaultRandom(),
  originCity: text("origin_city").notNull(),
  destinationCity: text("destination_city").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("route_searches_created_idx").on(table.createdAt)]);

export const carrierReviews = pgTable("carrier_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  carrierId: integer("carrier_id").notNull().references(() => catalogEntries.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cleanliness: integer("cleanliness").notNull(),
  driving: integer("driving").notNull(),
  politeness: integer("politeness").notNull(),
  punctuality: integer("punctuality").notNull(),
  comment: text("comment").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("carrier_reviews_customer_carrier_unique").on(table.customerId, table.carrierId)]);

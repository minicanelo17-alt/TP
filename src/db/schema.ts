import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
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
  resetTokenHash: text("reset_token_hash"),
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
  businessPriceKopecks: integer("business_price_kopecks").notNull().default(1499000),
  premiumPriceKopecks: integer("premium_price_kopecks").notNull().default(2999000),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const carrierPayments = pgTable("carrier_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  providerPaymentId: text("provider_payment_id").unique(),
  confirmationUrl: text("confirmation_url"),
  status: text("status", { enum: ["pending", "succeeded", "canceled"] }).notNull().default("pending"),
  /** paid — ЮKassa; promo — free offer claimed by the carrier; grant — free period given by the owner. */
  source: text("source", { enum: ["paid", "promo", "grant"] }).notNull().default("paid"),
  grantNote: text("grant_note"),
  /** Placement plan bought or granted: base («Старт»), business («Бизнес»), premium («Премиум»). */
  plan: text("plan", { enum: ["base", "business", "premium"] }).notNull().default("base"),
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
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  website: text("website"),
  experienceYears: integer("experience_years").notNull().default(1),
  paymentTerms: text("payment_terms"),
  directPaymentUrl: text("direct_payment_url"),
  paymentRequisites: text("payment_requisites"),
  description: text("description"),
  cities: jsonb("cities").$type<string[]>().notNull().default([]),
  amenities: jsonb("amenities").$type<string[]>().notNull().default([]),
  childrenAllowed: boolean("children_allowed").notNull().default(false),
  gaiNotificationSupport: boolean("gai_notification_support").notNull().default(false),
  childrenEquipment: jsonb("children_equipment").$type<string[]>().notNull().default([]),
  unavailableDates: jsonb("unavailable_dates").$type<string[]>().notNull().default([]),
  /** Email the carrier about new open tenders in its cities (Business and Premium plans). */
  notifyTenders: boolean("notify_tenders").notNull().default(true),
  corporateShuttle: boolean("corporate_shuttle").notNull().default(false),
  status: text("status", { enum: ["draft", "pending_review", "approved", "rejected"] }).notNull().default("draft"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const carrierVehicles = pgTable("carrier_vehicles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["bus", "minibus", "van"] }).notNull().default("bus"),
  model: text("model").notNull(),
  busClass: text("bus_class", { enum: ["medium", "large", "double_decker"] }).notNull().default("medium"),
  seats: integer("seats").notNull(),
  year: integer("year").notNull(),
  pricePerDay: integer("price_per_day").notNull(),
  photoUrl: text("photo_url"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  amenities: text("amenities"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const carrierOrders = pgTable("carrier_orders", {
  id: serial("id").primaryKey(),
  carrierUserId: uuid("carrier_user_id").references(() => users.id, { onDelete: "set null" }),
  carrierId: integer("carrier_id").notNull(),
  carrierName: text("carrier_name").notNull(),
  customerUserId: uuid("customer_user_id").references(() => users.id, { onDelete: "set null" }),
  origin: text("origin").notNull(),
  destination: text("destination").notNull(),
  tripDate: text("trip_date").notNull(),
  tripTime: text("trip_time").notNull().default("09:00"),
  passengers: integer("passengers").notNull(),
  contactName: text("contact_name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull().default(""),
  organization: text("organization").notNull().default(""),
  notes: text("notes").notNull().default(""),
  isChildrenTrip: boolean("is_children_trip").notNull().default(false),
  status: text("status", { enum: ["pending", "approved", "paid", "completed", "cancelled", "declined"] }).notNull().default("pending"),
  amount: integer("amount").notNull().default(0),
  customerReportedPaidAt: timestamp("customer_reported_paid_at", { withTimezone: true }),
  /** Carrier marked the trip as performed and asked the customer to confirm. */
  carrierCompletedAt: timestamp("carrier_completed_at", { withTimezone: true }),
  /** Customer confirmed the trip took place — the deal is completed and can be rated. */
  completedAt: timestamp("completed_at", { withTimezone: true }),
  /** Customer reported that the trip did not happen or went wrong. */
  customerIssueAt: timestamp("customer_issue_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("carrier_orders_carrier_idx").on(table.carrierUserId, table.createdAt),
  index("carrier_orders_customer_idx").on(table.customerUserId, table.createdAt),
]);

export const carrierOrderMessages = pgTable("carrier_order_messages", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => carrierOrders.id, { onDelete: "cascade" }),
  senderRole: text("sender_role", { enum: ["customer", "carrier", "system"] }).notNull(),
  senderName: text("sender_name").notNull(),
  body: text("body").notNull(),
  offerAmount: integer("offer_amount"),
  offerPaymentUrl: text("offer_payment_url"),
  offerRequisites: text("offer_requisites"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("carrier_order_messages_order_idx").on(table.orderId, table.createdAt)]);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Documents exchanged in a deal chat: invoices, contracts, payment receipts. */
export const orderAttachments = pgTable("order_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: integer("order_id").notNull().references(() => carrierOrders.id, { onDelete: "cascade" }),
  messageId: integer("message_id").references(() => carrierOrderMessages.id, { onDelete: "cascade" }),
  uploaderRole: text("uploader_role", { enum: ["customer", "carrier"] }).notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("order_attachments_order_idx").on(table.orderId, table.createdAt)]);

export const routeTenders = pgTable("route_tenders", {
  invited: uuid("invited").array(),
  awardOrder: integer("award_order").references(()=>carrierOrders.id,{onDelete:"set null"}),
  id: serial("id").primaryKey(),
  customerUserId: uuid("customer_user_id").references(() => users.id, { onDelete: "set null" }),
  origin: text("origin").notNull(),
  destination: text("destination").notNull(),
  tripDate: text("trip_date").notNull(),
  tripTime: text("trip_time").notNull().default("09:00"),
  passengers: integer("passengers").notNull(),
  isChildrenTrip: boolean("is_children_trip").notNull().default(false),
  targetBudget: integer("target_budget"),
  contactName: text("contact_name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull().default(""),
  organization: text("organization").notNull().default(""),
  notes: text("notes").notNull().default(""),
  status: text("status", { enum: ["open", "accepted", "closed"] }).notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("route_tenders_status_idx").on(table.status, table.createdAt)]);

export const tenderOffers = pgTable("tender_offers", {
  id: serial("id").primaryKey(),
  tenderId: integer("tender_id").notNull().references(() => routeTenders.id, { onDelete: "cascade" }),
  carrierUserId: uuid("carrier_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  carrierName: text("carrier_name").notNull(),
  vehicleProposed: text("vehicle_proposed").notNull(),
  price: integer("price").notNull(),
  comment: text("comment").notNull().default(""),
  status: text("status", { enum: ["pending", "accepted", "declined"] }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("tender_offers_tender_carrier_unique").on(table.tenderId, table.carrierUserId)]);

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

/** Proof of consent (152-FZ): who agreed, to which document edition, in which form and when. */
export const userConsents = pgTable("user_consents", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  email: text("email"),
  documents: jsonb("documents").$type<string[]>().notNull(),
  version: text("version").notNull(),
  context: text("context", { enum: ["register", "booking", "tender", "carrier_profile", "support"] }).notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("user_consents_user_idx").on(table.userId, table.createdAt)]);

/**
 * Anonymous activity on a carrier card for the carrier's own analytics.
 * One row per visitor, card, event type and day (visitor id is stored only as a salted hash).
 */
export const carrierEvents = pgTable("carrier_events", {
  id: serial("id").primaryKey(),
  carrierId: integer("carrier_id").notNull(),
  type: text("type", { enum: ["impression", "view", "phone", "whatsapp", "website", "booking_start", "favorite"] }).notNull(),
  visitorHash: text("visitor_hash").notNull(),
  day: text("day").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("carrier_events_unique_idx").on(table.carrierId, table.type, table.visitorHash, table.day),
  index("carrier_events_carrier_day_idx").on(table.carrierId, table.day),
]);

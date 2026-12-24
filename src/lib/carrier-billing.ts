import { and, count, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { carrierPayments, carrierProfiles, platformSettings, users } from "@/db/schema";
import { PLANS, type PlanId } from "@/lib/plans";

/**
 * Receipt (54-FZ) mode:
 *  - "yookassa" — the shop has «Чеки от ЮKassa» or a connected online cash register: a receipt is sent with each payment;
 *  - "off" (default) — no receipt data (self-employed: receipts are issued in «Мой налог»; or receipts are not connected yet).
 */
const receiptMode = () => ((process.env.YOOKASSA_RECEIPT || "off").trim().toLowerCase() === "yookassa" ? "yookassa" : "off");
const vatCode = () => Number(process.env.YOOKASSA_VAT_CODE || "1");
const taxSystem = () => Number(process.env.YOOKASSA_TAX_SYSTEM || "0");

export const paymentConfigured = () =>
  Boolean(process.env.YOOKASSA_SHOP_ID?.trim() && process.env.YOOKASSA_SECRET_KEY?.trim() &&
    /^https:\/\//.test(process.env.APP_URL || "") &&
    (receiptMode() === "off" || (Number.isInteger(vatCode()) && vatCode() >= 1 && vatCode() <= 12)));

export async function getPlatformSettings() {
  await db.insert(platformSettings).values({ id: 1 }).onConflictDoNothing();
  const [settings] = await db.select().from(platformSettings).where(eq(platformSettings.id, 1)).limit(1);
  return settings;
}

/** Monthly price of a plan in kopecks. */
export function planPriceKopecks(settings: typeof platformSettings.$inferSelect, plan: PlanId) {
  return plan === "premium" ? settings.premiumPriceKopecks : plan === "business" ? settings.businessPriceKopecks : settings.subscriptionPriceKopecks;
}

export async function getPromoAvailability() {
  const settings = await getPlatformSettings();
  const [row] = await db.select({ count: count() }).from(carrierPayments).where(and(eq(carrierPayments.source, "promo"), eq(carrierPayments.status, "succeeded")));
  return { enabled: settings.promoEnabled, limit: settings.promoLimit, months: settings.promoMonths,
    claimed: row.count, remaining: Math.max(0, settings.promoLimit - row.count) };
}

export async function claimIntroductoryOffer(userId: string, requestedInn: string) {
  const inn = requestedInn.trim();
  if (!/^(\d{10}|\d{12})$/.test(inn)) throw new Error("Для бесплатного периода укажите ИНН компании или ИП (10 или 12 цифр).");
  return db.transaction(async (tx) => {
    await tx.insert(platformSettings).values({ id: 1 }).onConflictDoNothing();
    // Serialize claims across all app instances: the 11th company cannot take a free place.
    await tx.execute(sql`SELECT id FROM platform_settings WHERE id = 1 FOR UPDATE`);
    const [settings] = await tx.select().from(platformSettings).where(eq(platformSettings.id, 1)).limit(1);
    const [owner] = await tx.select({ inn: users.inn, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    if (!owner || owner.role !== "carrier") throw new Error("Акция доступна только зарегистрированным перевозчикам.");
    if (owner.inn && owner.inn !== inn) throw new Error("ИНН не совпадает с данными регистрации.");
    if (!settings.promoEnabled) throw new Error("Акция сейчас не действует.");
    const [taken] = await tx.select({ count: count() }).from(carrierPayments).where(and(eq(carrierPayments.source, "promo"), eq(carrierPayments.status, "succeeded")));
    if (taken.count >= settings.promoLimit) throw new Error("Бесплатные места закончились.");
    const [previous] = await tx.select({ id: carrierPayments.id }).from(carrierPayments)
      .where(and(eq(carrierPayments.userId, userId), eq(carrierPayments.status, "succeeded")))
      .limit(1);
    if (previous) throw new Error("У этой компании уже есть оформленное размещение.");
    const [openInvoice] = await tx.select({ id: carrierPayments.id }).from(carrierPayments)
      .where(and(eq(carrierPayments.userId, userId), eq(carrierPayments.status, "pending"), isNotNull(carrierPayments.providerPaymentId)))
      .limit(1);
    if (openInvoice) throw new Error("У этой компании уже создан платёж. Дождитесь его отмены перед участием в акции.");
    const [usedInn] = await tx.select({ id: carrierPayments.id }).from(carrierPayments).where(eq(carrierPayments.promoInn, inn)).limit(1);
    if (usedInn) throw new Error("На этот ИНН бесплатный период уже оформлен.");
    // The introductory period is given on the Business plan so new carriers try the paid features.
    await tx.insert(carrierPayments).values({ userId, source: "promo", promoInn: inn, status: "succeeded", plan: "business",
      periodMonths: settings.promoMonths, amountKopecks: 0, paidAt: new Date() });
    if (!owner.inn) await tx.update(users).set({ inn }).where(eq(users.id, userId));
    return { months: settings.promoMonths, remaining: settings.promoLimit - taken.count - 1 };
  });
}

type ProviderPayment = {
  id: string;
  status: string;
  amount: { value: string; currency: string };
  confirmation?: { confirmation_url?: string };
  metadata?: Record<string, string>;
};

async function providerRequest(path: string, init?: RequestInit): Promise<ProviderPayment> {
  if (!paymentConfigured()) throw new Error("Приём платежей пока не подключён.");
  const basic = Buffer.from(`${process.env.YOOKASSA_SHOP_ID!.trim()}:${process.env.YOOKASSA_SECRET_KEY!.trim()}`).toString("base64");
  const response = await fetch(`https://api.yookassa.ru/v3/payments${path}`, {
    ...init,
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json", ...init?.headers },
    cache: "no-store", signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    // Log the provider's reason (never the keys) so misconfiguration is visible in the app log.
    const reason = await response.json().catch(() => null) as { code?: string; description?: string; parameter?: string } | null;
    console.error(`[yookassa] HTTP ${response.status} ${reason?.code ?? ""} ${reason?.parameter ?? ""} ${reason?.description ?? ""}`.trim());
    throw new Error("Платёжный сервис временно недоступен. Попробуйте позже.");
  }
  return response.json() as Promise<ProviderPayment>;
}

export async function createProviderPayment(localId: string, email: string, amountKopecks: number, plan: PlanId = "base") {
  const amount = (amountKopecks / 100).toFixed(2);
  const title = `Размещение перевозчика TransPort, тариф «${PLANS[plan].name}» — 1 месяц`;
  return providerRequest("", {
    method: "POST",
    headers: { "Idempotence-Key": localId },
    body: JSON.stringify({
      amount: { value: amount, currency: "RUB" }, capture: true,
      confirmation: { type: "redirect", return_url: `${process.env.APP_URL}/account/carrier?payment=return` },
      description: title,
      metadata: { carrierPaymentId: localId },
      ...(receiptMode() === "yookassa" ? { receipt: {
        customer: { email },
        ...(taxSystem() >= 1 && taxSystem() <= 6 ? { tax_system_code: taxSystem() } : {}),
        items: [{ description: title,
          quantity: "1.00", amount: { value: amount, currency: "RUB" },
          vat_code: vatCode(), payment_mode: "full_payment", payment_subject: "service" }],
      } } : {}),
    }),
  });
}

export async function latestPayment(userId: string) {
  const [row] = await db.select().from(carrierPayments).where(eq(carrierPayments.userId, userId))
    .orderBy(desc(carrierPayments.createdAt)).limit(1);
  return row || null;
}

export async function paidEntitlement(userId: string) {
  const [row] = await db.select().from(carrierPayments).where(and(
    eq(carrierPayments.userId, userId), eq(carrierPayments.status, "succeeded"),
    or(isNull(carrierPayments.periodEndsAt), gt(carrierPayments.periodEndsAt, new Date())),
  )).orderBy(desc(carrierPayments.paidAt)).limit(1);
  return row || null;
}

function subscriptionEnd(startsAt: Date, months: number) {
  const target = new Date(Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const result = new Date(startsAt);
  result.setUTCFullYear(target.getUTCFullYear(), target.getUTCMonth(), Math.min(startsAt.getUTCDate(), lastDay));
  return result;
}

/** Re-query the processor: never trust a client redirect or an unsigned webhook body. */
export async function reconcilePayment(providerId: string) {
  if (!providerId || providerId.length > 100) return;
  const verified = await providerRequest(`/${encodeURIComponent(providerId)}`);
  const localId = verified.metadata?.carrierPaymentId;
  if (!localId || !/^[0-9a-f-]{36}$/i.test(localId) || verified.id !== providerId) return;
  const [local] = await db.select().from(carrierPayments).where(eq(carrierPayments.id, localId)).limit(1);
  if (!local || local.source !== "paid" || (local.providerPaymentId && local.providerPaymentId !== providerId)) return;
  if (verified.amount.currency !== "RUB" || verified.amount.value !== (local.amountKopecks / 100).toFixed(2)) return;

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM carrier_payments WHERE id = ${localId} FOR UPDATE`);
    const [fresh] = await tx.select().from(carrierPayments).where(eq(carrierPayments.id, localId)).limit(1);
    if (!fresh || fresh.status !== "pending") return;
    if (verified.status === "succeeded") {
      const [profile] = await tx.select({ status: carrierProfiles.status }).from(carrierProfiles).where(eq(carrierProfiles.userId, fresh.userId)).limit(1);
      const startsAt = profile?.status === "approved" ? new Date() : null;
      await tx.update(carrierPayments).set({ status: "succeeded", paidAt: new Date(), providerPaymentId: providerId,
        periodStartsAt: startsAt, periodEndsAt: startsAt ? subscriptionEnd(startsAt, fresh.periodMonths) : null })
        .where(eq(carrierPayments.id, localId));
    } else if (verified.status === "canceled") {
      await tx.update(carrierPayments).set({ status: "canceled", providerPaymentId: providerId })
        .where(eq(carrierPayments.id, localId));
    }
  });
}

export async function reconcileOwnPending(userId: string) {
  const pending = await latestPayment(userId);
  if (pending?.status === "pending" && pending.providerPaymentId && paymentConfigured()) {
    await reconcilePayment(pending.providerPaymentId);
  }
}

/** On approval, start every paid or granted period that has not started yet, one after another. */
export async function startFirstPeriodAfterApproval(userId: string) {
  // Invoked by moderation, never by a carrier or client callback.
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`);
    const rows = await tx.select().from(carrierPayments)
      .where(and(eq(carrierPayments.userId, userId), eq(carrierPayments.status, "succeeded")))
      .orderBy(carrierPayments.paidAt);
    let cursor = new Date();
    for (const row of rows) if (row.periodEndsAt && row.periodEndsAt > cursor) cursor = row.periodEndsAt;
    for (const row of rows) {
      if (row.periodStartsAt) continue;
      const end = subscriptionEnd(cursor, row.periodMonths);
      await tx.update(carrierPayments).set({ periodStartsAt: cursor, periodEndsAt: end }).where(eq(carrierPayments.id, row.id));
      cursor = end;
    }
  });
}

/** Owner gives a carrier a free placement period; it is queued after any active period. */
export async function grantFreePeriod(userId: string, months: number, note: string | null, plan: PlanId = "business") {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`);
    const [owner] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    if (!owner || owner.role !== "carrier") throw new Error("Перевозчик не найден.");
    const [profile] = await tx.select({ status: carrierProfiles.status }).from(carrierProfiles).where(eq(carrierProfiles.userId, userId)).limit(1);
    const rows = await tx.select().from(carrierPayments)
      .where(and(eq(carrierPayments.userId, userId), eq(carrierPayments.status, "succeeded")));
    const now = new Date();
    let startsAt: Date | null = null;
    if (profile?.status === "approved") {
      startsAt = now;
      for (const row of rows) if (row.periodEndsAt && row.periodEndsAt > startsAt) startsAt = row.periodEndsAt;
    }
    const [created] = await tx.insert(carrierPayments).values({
      userId, source: "grant", status: "succeeded", plan, periodMonths: months, amountKopecks: 0, paidAt: now,
      periodStartsAt: startsAt, periodEndsAt: startsAt ? subscriptionEnd(startsAt, months) : null, grantNote: note,
    }).returning();
    return created;
  });
}

/** Cancel a period given by the owner (paid periods are refunded through ЮKassa, not here). */
export async function revokeGrant(paymentId: string) {
  const [row] = await db.update(carrierPayments).set({ status: "canceled" })
    .where(and(eq(carrierPayments.id, paymentId), eq(carrierPayments.source, "grant"), eq(carrierPayments.status, "succeeded")))
    .returning({ id: carrierPayments.id });
  return Boolean(row);
}

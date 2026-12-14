import { and, count, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { carrierPayments, carrierProfiles, platformSettings, users } from "@/db/schema";

export const paymentConfigured = () =>
  Boolean(process.env.YOOKASSA_SHOP_ID && process.env.YOOKASSA_SECRET_KEY &&
    /^https:\/\//.test(process.env.APP_URL || "") &&
    /^(?:[1-9]|10)$/.test(process.env.YOOKASSA_VAT_CODE || ""));

export async function getPlatformSettings() {
  await db.insert(platformSettings).values({ id: 1 }).onConflictDoNothing();
  const [settings] = await db.select().from(platformSettings).where(eq(platformSettings.id, 1)).limit(1);
  return settings;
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
    await tx.insert(carrierPayments).values({ userId, source: "promo", promoInn: inn, status: "succeeded",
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
  const basic = Buffer.from(`${process.env.YOOKASSA_SHOP_ID}:${process.env.YOOKASSA_SECRET_KEY}`).toString("base64");
  const response = await fetch(`https://api.yookassa.ru/v3/payments${path}`, {
    ...init,
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json", ...init?.headers },
    cache: "no-store", signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("Платёжный сервис временно недоступен. Попробуйте позже.");
  return response.json() as Promise<ProviderPayment>;
}

export async function createProviderPayment(localId: string, email: string, amountKopecks: number) {
  const amount = (amountKopecks / 100).toFixed(2);
  return providerRequest("", {
    method: "POST",
    headers: { "Idempotence-Key": localId },
    body: JSON.stringify({
      amount: { value: amount, currency: "RUB" }, capture: true,
      confirmation: { type: "redirect", return_url: `${process.env.APP_URL}/account/carrier?payment=return` },
      description: "Размещение перевозчика TransPort — 1 месяц",
      metadata: { carrierPaymentId: localId },
      receipt: { customer: { email }, items: [{ description: "Размещение перевозчика TransPort — 1 месяц",
        quantity: "1.00", amount: { value: amount, currency: "RUB" },
        vat_code: Number(process.env.YOOKASSA_VAT_CODE), payment_mode: "full_payment", payment_subject: "service" }] },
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

export function subscriptionEnd(startsAt: Date, months: number) {
  const target = new Date(Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const result = new Date(startsAt);
  result.setUTCFullYear(target.getUTCFullYear(), target.getUTCMonth(), Math.min(startsAt.getUTCDate(), lastDay));
  return result;
}

/** Владелец наделяет конкретного перевозчика бесплатной подпиской на выбранное число месяцев */
export async function grantFreeSubscription(userId: string, months: number, note?: string) {
  if (!Number.isInteger(months) || months < 1 || months > 60) {
    throw new Error("Срок подписки должен составлять от 1 до 60 месяцев.");
  }
  const [carrierUser] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!carrierUser || carrierUser.role !== "carrier") {
    throw new Error("Перевозчик не найден.");
  }

  // Если уже есть активная подписка — продлеваем с даты её окончания, иначе — с текущего момента
  const active = await paidEntitlement(userId);
  const now = new Date();
  const baseStart = active?.periodEndsAt && active.periodEndsAt > now ? active.periodEndsAt : now;
  const startsAt = active?.periodStartsAt || now;
  const endsAt = subscriptionEnd(baseStart, months);

  const [created] = await db
    .insert(carrierPayments)
    .values({
      userId,
      source: "promo",
      status: "succeeded",
      periodMonths: months,
      amountKopecks: 0,
      paidAt: now,
      periodStartsAt: startsAt,
      periodEndsAt: endsAt,
    })
    .returning();

  return {
    ok: true,
    paymentId: created.id,
    periodStartsAt: startsAt.toISOString(),
    periodEndsAt: endsAt.toISOString(),
    months,
  };
}

/** Аннулирование активной подписки перевозчика владельцем */
export async function revokeCarrierSubscription(userId: string) {
  const now = new Date();
  await db
    .update(carrierPayments)
    .set({ periodEndsAt: now, status: "canceled" })
    .where(and(eq(carrierPayments.userId, userId), eq(carrierPayments.status, "succeeded")));
  return { ok: true };
}

/** Полный список перевозчиков с информацией об их подписке для кабинета владельца */
export async function listCarriersWithSubscriptions() {
  const [carrierUsers, profiles, payments] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        companyName: users.companyName,
        inn: users.inn,
        phone: users.phone,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.role, "carrier"))
      .orderBy(desc(users.createdAt)),
    db.select().from(carrierProfiles),
    db
      .select()
      .from(carrierPayments)
      .where(eq(carrierPayments.status, "succeeded"))
      .orderBy(desc(carrierPayments.paidAt)),
  ]);

  const now = new Date();

  return carrierUsers.map((u) => {
    const profile = profiles.find((p) => p.userId === u.id);
    const userPayments = payments.filter((p) => p.userId === u.id);
    const active = userPayments.find((p) => !p.periodEndsAt || p.periodEndsAt > now);
    const endsAt = active?.periodEndsAt || null;
    const daysLeft = endsAt
      ? Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    return {
      userId: u.id,
      companyName: profile?.companyName || u.companyName || u.name,
      inn: profile?.inn || u.inn || "—",
      phone: profile?.phone || u.phone || "—",
      email: u.email,
      registeredAt: u.createdAt.toISOString(),
      profileStatus: profile?.status || "no_profile",
      hasActiveSubscription: Boolean(active),
      subscriptionSource: active?.source || null,
      periodStartsAt: active?.periodStartsAt?.toISOString() || null,
      periodEndsAt: endsAt ? endsAt.toISOString() : null,
      daysLeft,
    };
  });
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

export async function startFirstPeriodAfterApproval(userId: string) {
  // Invoked by a future moderation action, never by a carrier or client callback.
  const entitlement = await paidEntitlement(userId);
  if (!entitlement || entitlement.periodStartsAt) return;
  const startsAt = new Date();
  await db.update(carrierPayments).set({ periodStartsAt: startsAt,
    periodEndsAt: subscriptionEnd(startsAt, entitlement.periodMonths) }).where(eq(carrierPayments.id, entitlement.id));
}

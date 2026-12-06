import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierPayments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createProviderPayment, getPlatformSettings, latestPayment, paidEntitlement, paymentConfigured, reconcileOwnPending } from "@/lib/carrier-billing";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return respond({ error: "Войдите в аккаунт." }, 401);
  if (user.role !== "carrier") return respond({ error: "Оплата доступна только перевозчикам." }, 403);
  if (await paidEntitlement(user.id)) return respond({ error: "Размещение уже оформлено." }, 409);
  if (!paymentConfigured()) return respond({ error: "Онлайн-оплата ещё не подключена. Пока вы не можете оплатить подписку." }, 503);
  const previous = await latestPayment(user.id);
  if (previous?.status === "pending" && previous.confirmationUrl && previous.createdAt.getTime() > Date.now() - 30 * 60_000) {
    return respond({ url: previous.confirmationUrl });
  }
  try {
    const settings = await getPlatformSettings();
    const [local] = await db.insert(carrierPayments).values({ userId: user.id,
      source: "paid", periodMonths: 1, amountKopecks: settings.subscriptionPriceKopecks }).returning();
    const payment = await createProviderPayment(local.id, user.email, local.amountKopecks);
    const url = payment.confirmation?.confirmation_url;
    if (!url || !/^https:\/\//.test(url)) throw new Error("Платёжный сервис не вернул ссылку на оплату.");
    await db.update(carrierPayments).set({ providerPaymentId: payment.id, confirmationUrl: url }).where(eq(carrierPayments.id, local.id));
    return respond({ url });
  } catch {
    return respond({ error: "Не удалось создать платёж. Попробуйте позже." }, 502);
  }
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return respond({ error: "Войдите в аккаунт." }, 401);
  if (user.role !== "carrier") return respond({ error: "Только для перевозчиков." }, 403);
  try { await reconcileOwnPending(user.id); } catch { /* provider may be unavailable */ }
  const [entitlement, payment, settings] = await Promise.all([
    paidEntitlement(user.id), latestPayment(user.id), getPlatformSettings(),
  ]);
  return respond({ paid: Boolean(entitlement), status: payment?.status || "not_paid",
    accessType: entitlement?.source || null, periodEndsAt: entitlement?.periodEndsAt?.toISOString() || null,
    configured: paymentConfigured(), priceRub: settings.subscriptionPriceKopecks / 100 });
}

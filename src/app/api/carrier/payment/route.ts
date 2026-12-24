import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierPayments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createProviderPayment, getPlatformSettings, latestPayment, paidEntitlement, paymentConfigured, planPriceKopecks, reconcileOwnPending } from "@/lib/carrier-billing";
import { activePlans } from "@/lib/carrier-trust";
import { PLANS, isPlan } from "@/lib/plans";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return respond({ error: "Войдите в аккаунт." }, 401);
  if (user.role !== "carrier") return respond({ error: "Оплата доступна только перевозчикам." }, 403);
  let requested: unknown = "base";
  try { requested = ((await request.json()) as { plan?: unknown })?.plan ?? "base"; } catch { /* default plan */ }
  const plan = isPlan(requested) ? requested : "base";
  if (await paidEntitlement(user.id)) {
    // An active carrier may only move up to a higher plan.
    const current = (await activePlans([user.id])).get(user.id) ?? "base";
    if (PLANS[plan].rank <= PLANS[current].rank) return respond({ error: `У вас уже действует тариф «${PLANS[current].name}».` }, 409);
  }
  if (!paymentConfigured()) return respond({ error: "Онлайн-оплата ещё не подключена. Пока вы не можете оплатить подписку." }, 503);
  const previous = await latestPayment(user.id);
  if (previous?.status === "pending" && previous.plan === plan && previous.confirmationUrl && previous.createdAt.getTime() > Date.now() - 30 * 60_000) {
    return respond({ url: previous.confirmationUrl });
  }
  try {
    const settings = await getPlatformSettings();
    const [local] = await db.insert(carrierPayments).values({ userId: user.id, plan,
      source: "paid", periodMonths: 1, amountKopecks: planPriceKopecks(settings, plan) }).returning();
    const payment = await createProviderPayment(local.id, user.email, local.amountKopecks, plan);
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

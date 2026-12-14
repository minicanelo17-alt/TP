import { eq } from "drizzle-orm";
import { db } from "@/db";
import { platformSettings } from "@/db/schema";
import { getPlatformSettings, getPromoAvailability, paymentConfigured } from "@/lib/carrier-billing";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!await ownerLoggedIn()) return respond({ error: "Войдите как владелец." }, 401);
  const [settings, promotion] = await Promise.all([getPlatformSettings(), getPromoAvailability()]);
  const appUrl = (process.env.APP_URL || "https://transportforpassengers.ru").replace(/\/$/, "");
  return respond({
    priceRub: settings.subscriptionPriceKopecks / 100,
    promotion,
    yookassa: {
      configured: paymentConfigured(),
      shopId: process.env.YOOKASSA_SHOP_ID ? String(process.env.YOOKASSA_SHOP_ID).trim() : null,
      vatCode: process.env.YOOKASSA_VAT_CODE ? String(process.env.YOOKASSA_VAT_CODE).trim() : null,
      webhookUrl: `${appUrl}/api/payments/yookassa`,
    },
  });
}

export async function PUT(request: Request) {
  if (!await ownerLoggedIn()) return respond({ error: "Войдите как владелец." }, 401);
  if (Number(request.headers.get("content-length") || 0) > 1000) return respond({ error: "Слишком большой запрос." }, 413);
  try {
    const raw = await request.text();
    if (raw.length > 1000) return respond({ error: "Слишком большой запрос." }, 413);
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== "object" || !("priceRub" in body) || !("promoEnabled" in body)) return respond({ error: "Проверьте настройки." }, 400);
    const price = body.priceRub;
    const promoEnabled = body.promoEnabled;
    const rawMonths = "promoMonths" in body ? Number(body.promoMonths) : 3;
    const promoMonths = Number.isInteger(rawMonths) && rawMonths >= 1 && rawMonths <= 60 ? rawMonths : 3;
    const rawLimit = "promoLimit" in body ? Number(body.promoLimit) : 10;
    const promoLimit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 5000 ? rawLimit : 10;

    if (typeof price !== "number" || !Number.isInteger(price) || price < 100 || price > 1_000_000 || typeof promoEnabled !== "boolean") {
      return respond({ error: "Цена должна быть целым числом от 100 до 1 000 000 ₽." }, 400);
    }
    await getPlatformSettings();
    await db.update(platformSettings).set({
      subscriptionPriceKopecks: Number(price) * 100,
      promoEnabled,
      promoMonths,
      promoLimit,
      updatedAt: new Date(),
    }).where(eq(platformSettings.id, 1));
    return respond({ ok: true });
  } catch { return respond({ error: "Не удалось сохранить настройки." }, 500); }
}

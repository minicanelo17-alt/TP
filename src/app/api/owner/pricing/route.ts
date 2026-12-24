import { eq } from "drizzle-orm";
import { db } from "@/db";
import { platformSettings } from "@/db/schema";
import { getPlatformSettings, getPromoAvailability } from "@/lib/carrier-billing";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!await ownerLoggedIn()) return respond({ error: "Войдите как владелец." }, 401);
  const [settings, promotion] = await Promise.all([getPlatformSettings(), getPromoAvailability()]);
  return respond({ priceRub: settings.subscriptionPriceKopecks / 100, businessRub: settings.businessPriceKopecks / 100,
    premiumRub: settings.premiumPriceKopecks / 100, promotion });
}

export async function PUT(request: Request) {
  if (!await ownerLoggedIn()) return respond({ error: "Войдите как владелец." }, 401);
  if (Number(request.headers.get("content-length") || 0) > 1000) return respond({ error: "Слишком большой запрос." }, 413);
  try {
    const raw = await request.text();
    if (raw.length > 1000) return respond({ error: "Слишком большой запрос." }, 413);
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== "object" || !("priceRub" in body) || !("promoEnabled" in body)) return respond({ error: "Проверьте настройки." }, 400);
    const input = body as Record<string, unknown>;
    const price = input.priceRub;
    const promoEnabled = input.promoEnabled;
    if (typeof price !== "number" || !Number.isInteger(price) || price < 100 || price > 1_000_000 || typeof promoEnabled !== "boolean") {
      return respond({ error: "Цена должна быть целым числом от 100 до 1 000 000 ₽." }, 400);
    }
    const current = await getPlatformSettings();
    const promoMonths = input.promoMonths === undefined ? current.promoMonths : Number(input.promoMonths);
    const promoLimit = input.promoLimit === undefined ? current.promoLimit : Number(input.promoLimit);
    if (!Number.isInteger(promoMonths) || promoMonths < 1 || promoMonths > 24) return respond({ error: "Срок бесплатного периода — от 1 до 24 месяцев." }, 400);
    if (!Number.isInteger(promoLimit) || promoLimit < 0 || promoLimit > 10_000) return respond({ error: "Число бесплатных мест — от 0 до 10 000." }, 400);
    const business = input.businessRub === undefined ? current.businessPriceKopecks / 100 : Number(input.businessRub);
    const premium = input.premiumRub === undefined ? current.premiumPriceKopecks / 100 : Number(input.premiumRub);
    for (const v of [business, premium]) {
      if (!Number.isInteger(v) || v < 100 || v > 1_000_000) return respond({ error: "Цены тарифов — целые числа от 100 до 1 000 000 ₽." }, 400);
    }
    await db.update(platformSettings).set({ subscriptionPriceKopecks: Number(price) * 100, businessPriceKopecks: business * 100,
      premiumPriceKopecks: premium * 100, promoEnabled, promoMonths, promoLimit, updatedAt: new Date() }).where(eq(platformSettings.id, 1));
    return respond({ ok: true });
  } catch { return respond({ error: "Не удалось сохранить настройки." }, 500); }
}

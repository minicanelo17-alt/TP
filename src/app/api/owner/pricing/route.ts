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
  return respond({ priceRub: settings.subscriptionPriceKopecks / 100, promotion });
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
    if (typeof price !== "number" || !Number.isInteger(price) || price < 100 || price > 1_000_000 || typeof promoEnabled !== "boolean") {
      return respond({ error: "Цена должна быть целым числом от 100 до 1 000 000 ₽." }, 400);
    }
    await getPlatformSettings();
    await db.update(platformSettings).set({ subscriptionPriceKopecks: Number(price) * 100,
      promoEnabled, updatedAt: new Date() }).where(eq(platformSettings.id, 1));
    return respond({ ok: true });
  } catch { return respond({ error: "Не удалось сохранить настройки." }, 500); }
}

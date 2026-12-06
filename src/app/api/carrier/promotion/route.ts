import { getCurrentUser } from "@/lib/auth";
import { claimIntroductoryOffer } from "@/lib/carrier-billing";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return respond({ error: "Войдите в аккаунт перевозчика." }, 401);
  if (user.role !== "carrier") return respond({ error: "Акция доступна только перевозчикам." }, 403);
  if (Number(request.headers.get("content-length") || 0) > 1000) return respond({ error: "Слишком большой запрос." }, 413);
  try {
    const raw = await request.text();
    if (raw.length > 1000) return respond({ error: "Слишком большой запрос." }, 413);
    const body: unknown = JSON.parse(raw);
    const inn = typeof body === "object" && body !== null && "inn" in body && typeof body.inn === "string" ? body.inn : user.inn || "";
    const result = await claimIntroductoryOffer(user.id, inn);
    return respond({ ok: true, ...result });
  } catch (error) {
    const pg = error as { code?: string; cause?: { code?: string }; message?: string };
    if (pg.code === "23505" || pg.cause?.code === "23505") return respond({ error: "На этот ИНН бесплатное размещение уже оформлено." }, 409);
    const allowed = ["Для бесплатного периода", "Акция", "Бесплатные места", "У этой компании", "На этот ИНН", "ИНН не совпадает"];
    return respond({ error: allowed.some((text) => pg.message?.startsWith(text)) ? pg.message : "Не удалось оформить акцию. Попробуйте позже." }, 409);
  }
}

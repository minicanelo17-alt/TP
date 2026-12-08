import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { carrierProfiles, routeTenders, tenderOffers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function getCarrierUser() {
  const user = await getCurrentUser();
  return user?.role === "carrier" ? user : null;
}

export async function GET() {
  const user = await getCarrierUser();
  if (!user) return json({ error: "Войдите как перевозчик." }, 403);
  try {
    const tenders = await db.select().from(routeTenders)
      .where(eq(routeTenders.status, "open"))
      .orderBy(desc(routeTenders.createdAt))
      .limit(100);
    const tenderIds = tenders.map((t) => t.id);
    const offers = tenderIds.length
      ? await db.select().from(tenderOffers).where(inArray(tenderOffers.tenderId, tenderIds))
      : [];
    return json({
      tenders: tenders.map((t) => {
        const list = offers.filter((o) => o.tenderId === t.id);
        const myOffer = list.find((o) => o.carrierUserId === user.id) || null;
        return {
          ...t,
          createdAt: t.createdAt.toISOString(),
          offersCount: list.length,
          myOffer: myOffer
            ? { ...myOffer, createdAt: myOffer.createdAt.toISOString() }
            : null,
        };
      }),
    });
  } catch {
    return json({ error: "Не удалось загрузить биржу заказов." }, 500);
  }
}

export async function POST(request: Request) {
  const user = await getCarrierUser();
  if (!user) return json({ error: "Войдите как перевозчик." }, 403);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch { return json({ error: "Некорректные данные." }, 400); }

  const tenderId = Number(body.tenderId);
  const price = Number(body.price);
  const vehicleProposed = typeof body.vehicleProposed === "string" ? body.vehicleProposed.trim().slice(0, 140) : "";
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) : "";

  if (!Number.isInteger(tenderId) || tenderId < 1) return json({ error: "Заявка не найдена." }, 400);
  if (!Number.isInteger(price) || price < 100 || price > 50_000_000) return json({ error: "Укажите корректную стоимость поездки." }, 400);
  if (vehicleProposed.length < 2) return json({ error: "Укажите транспорт, который вы предлагаете." }, 400);

  try {
    const [tender] = await db.select().from(routeTenders).where(eq(routeTenders.id, tenderId)).limit(1);
    if (!tender || tender.status !== "open") return json({ error: "Эта заявка уже закрыта." }, 409);

    const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
    if (!profile) return json({ error: "Сначала заполните анкету вашей компании." }, 400);

    await db.insert(tenderOffers).values({
      tenderId,
      carrierUserId: user.id,
      carrierName: profile.companyName,
      vehicleProposed,
      price,
      comment,
      status: "pending",
    }).onConflictDoUpdate({
      target: [tenderOffers.tenderId, tenderOffers.carrierUserId],
      set: {
        carrierName: profile.companyName,
        vehicleProposed,
        price,
        comment,
        status: "pending",
      },
    });
    return json({ ok: true });
  } catch {
    return json({ error: "Не удалось отправить предложение." }, 500);
  }
}

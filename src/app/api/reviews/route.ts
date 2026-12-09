import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrders, carrierReviews, catalogEntries, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const CRITERIA = ["cleanliness", "driving", "politeness", "punctuality"] as const;
type Criterion = (typeof CRITERIA)[number];
/** Order statuses that confirm the customer actually arranged a trip with this carrier. */
const CONFIRMED_ORDER: ("approved" | "paid")[] = ["approved", "paid"];

const shortName = (name: string) =>
  name.trim().split(/\s+/).map((part, index) => (index ? `${part[0]}.` : part)).join(" ");

async function visibleCarrier(carrierId: number) {
  const [entry] = await db.select({ id: catalogEntries.id }).from(catalogEntries)
    .where(and(eq(catalogEntries.id, carrierId), eq(catalogEntries.hidden, 0))).limit(1);
  return entry ?? null;
}

async function summary(carrierId: number, meId: string | null) {
  const rows = await db.select({ id: carrierReviews.id, name: users.name, customerId: carrierReviews.customerId,
    cleanliness: carrierReviews.cleanliness, driving: carrierReviews.driving,
    politeness: carrierReviews.politeness, punctuality: carrierReviews.punctuality,
    comment: carrierReviews.comment, createdAt: carrierReviews.createdAt, updatedAt: carrierReviews.updatedAt })
    .from(carrierReviews).innerJoin(users, eq(carrierReviews.customerId, users.id))
    .where(eq(carrierReviews.carrierId, carrierId));

  const authors = [...new Set(rows.map((row) => row.customerId))];
  const tripRows = authors.length
    ? await db.selectDistinct({ customerId: carrierOrders.customerUserId }).from(carrierOrders).where(and(
      eq(carrierOrders.carrierId, carrierId),
      inArray(carrierOrders.customerUserId, authors),
      inArray(carrierOrders.status, CONFIRMED_ORDER),
    ))
    : [];
  const withTrip = new Set(tripRows.map((row) => row.customerId));

  const mean = (row: Record<Criterion, number>) => CRITERIA.reduce((sum, key) => sum + row[key], 0) / CRITERIA.length;
  const average = (key: Criterion) =>
    rows.length ? Math.round(rows.reduce((sum, row) => sum + row[key], 0) / rows.length * 10) / 10 : 0;
  // Same scale as the public catalog (0–50), so cards, filters and this dialog always agree.
  const rating = rows.length ? Math.round(rows.reduce((sum, row) => sum + mean(row), 0) / rows.length * 10) : 0;
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars, count: rows.filter((row) => Math.round(mean(row)) === stars).length,
  }));

  const sorted = [...rows].sort((a, b) =>
    Number(b.customerId === meId) - Number(a.customerId === meId) || b.updatedAt.getTime() - a.updatedAt.getTime());
  return {
    reviews: sorted.map((row) => ({
      id: row.id, name: shortName(row.name), cleanliness: row.cleanliness, driving: row.driving,
      politeness: row.politeness, punctuality: row.punctuality, comment: row.comment,
      createdAt: row.createdAt.toISOString(),
      edited: row.updatedAt.getTime() - row.createdAt.getTime() > 60_000,
      tripConfirmed: withTrip.has(row.customerId),
      mine: row.customerId === meId,
    })),
    averages: Object.fromEntries(CRITERIA.map((key) => [key, average(key)])) as Record<Criterion, number>,
    rating,
    count: rows.length,
    distribution,
  };
}

async function readJson(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 5000) return null;
  try {
    const raw = await request.text();
    if (raw.length > 5000) return null;
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

export async function GET(request: Request) {
  const carrierId = Number(new URL(request.url).searchParams.get("carrierId"));
  if (!Number.isSafeInteger(carrierId) || carrierId < 1) return json({ error: "Укажите перевозчика." }, 400);
  try {
    const me = await getCurrentUser();
    if (!await visibleCarrier(carrierId)) return json({ error: "Перевозчик не найден." }, 404);
    const data = await summary(carrierId, me?.id ?? null);
    const myTrip = me?.role === "customer"
      ? (await db.select({ id: carrierOrders.id }).from(carrierOrders).where(and(
        eq(carrierOrders.carrierId, carrierId), eq(carrierOrders.customerUserId, me.id),
        inArray(carrierOrders.status, CONFIRMED_ORDER))).limit(1)).length > 0
      : false;
    return json({
      ...data,
      viewer: !me ? "guest" : me.role,
      canReview: me?.role === "customer",
      myTripConfirmed: myTrip,
    });
  } catch {
    return json({ error: "Не удалось загрузить отзывы." }, 500);
  }
}

export async function POST(request: Request) {
  const me = await getCurrentUser();
  if (!me) return json({ error: "Чтобы поставить оценку, войдите в аккаунт заказчика." }, 401);
  if (me.role !== "customer") return json({ error: "Оценки ставят только заказчики. Перевозчик не может оценивать компании." }, 403);
  const body = await readJson(request);
  if (!body) return json({ error: "Проверьте заполнение отзыва." }, 400);

  const carrierId = Number(body.carrierId);
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";
  const scores = Object.fromEntries(CRITERIA.map((key) => [key, Number(body[key])])) as Record<Criterion, number>;
  if (!Number.isSafeInteger(carrierId) || carrierId < 1) return json({ error: "Укажите перевозчика." }, 400);
  if (!CRITERIA.every((key) => Number.isInteger(scores[key]) && scores[key] >= 1 && scores[key] <= 5)) {
    return json({ error: "Поставьте от 1 до 5 звёзд по каждому из четырёх пунктов." }, 400);
  }
  if (comment.length < 10 || comment.length > 2000) {
    return json({ error: "Напишите комментарий от 10 до 2000 символов." }, 400);
  }
  try {
    if (!await visibleCarrier(carrierId)) return json({ error: "Перевозчик не найден." }, 404);
    await db.insert(carrierReviews).values({ carrierId, customerId: me.id, ...scores, comment })
      .onConflictDoUpdate({ target: [carrierReviews.customerId, carrierReviews.carrierId],
        set: { ...scores, comment, updatedAt: new Date() } });
    const data = await summary(carrierId, me.id);
    return json({ ok: true, rating: data.rating, count: data.count });
  } catch {
    return json({ error: "Не удалось сохранить отзыв. Попробуйте ещё раз." }, 500);
  }
}

export async function DELETE(request: Request) {
  const me = await getCurrentUser();
  if (!me) return json({ error: "Войдите в аккаунт заказчика." }, 401);
  if (me.role !== "customer") return json({ error: "Удалить можно только собственный отзыв заказчика." }, 403);
  const body = await readJson(request);
  const carrierId = Number(body?.carrierId);
  if (!Number.isSafeInteger(carrierId) || carrierId < 1) return json({ error: "Укажите перевозчика." }, 400);
  try {
    await db.delete(carrierReviews).where(and(eq(carrierReviews.carrierId, carrierId), eq(carrierReviews.customerId, me.id)));
    const data = await summary(carrierId, me.id);
    return json({ ok: true, rating: data.rating, count: data.count });
  } catch {
    return json({ error: "Не удалось удалить отзыв." }, 500);
  }
}

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierReviews, catalogEntries, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const carrierId = Number(new URL(request.url).searchParams.get("carrierId"));
  if (!Number.isSafeInteger(carrierId) || carrierId < 1) return json({ error: "Укажите перевозчика." }, 400);
  const me = await getCurrentUser();
  const entries = await db.select({ id: catalogEntries.id }).from(catalogEntries).where(and(eq(catalogEntries.id, carrierId), eq(catalogEntries.hidden, 0))).limit(1);
  if (!entries.length) return json({ error: "Перевозчик не найден." }, 404);
  const rows = await db.select({ id: carrierReviews.id, name: users.name, customerId: carrierReviews.customerId,
    cleanliness: carrierReviews.cleanliness, driving: carrierReviews.driving,
    politeness: carrierReviews.politeness, punctuality: carrierReviews.punctuality,
    comment: carrierReviews.comment, createdAt: carrierReviews.createdAt })
    .from(carrierReviews).innerJoin(users, eq(carrierReviews.customerId, users.id))
    .where(eq(carrierReviews.carrierId, carrierId));
  const average = (key: "cleanliness" | "driving" | "politeness" | "punctuality") =>
    rows.length ? Math.round(rows.reduce((sum, row) => sum + row[key], 0) / rows.length * 10) / 10 : 0;
  return json({
    reviews: rows.map((row) => ({ id: row.id, name: row.name.trim().split(/\s+/).map((part, index) => index ? `${part[0]}.` : part).join(" "), cleanliness: row.cleanliness,
      driving: row.driving, politeness: row.politeness, punctuality: row.punctuality,
      comment: row.comment, createdAt: row.createdAt.toISOString() })),
    averages: { cleanliness: average("cleanliness"), driving: average("driving"),
      politeness: average("politeness"), punctuality: average("punctuality") },
    count: rows.length,
    canReview: me?.role === "customer",
    myReview: rows.find((row) => row.customerId === me?.id)?.id || null,
  });
}

export async function POST(request: Request) {
  const me = await getCurrentUser();
  if (!me) return json({ error: "Для отзыва войдите в аккаунт заказчика." }, 401);
  if (me.role !== "customer") return json({ error: "Оценку может оставить только заказчик." }, 403);
  if (Number(request.headers.get("content-length") || 0) > 5000) return json({ error: "Слишком длинный отзыв." }, 413);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 5000) return json({ error: "Слишком длинный отзыв." }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Проверьте заполнение отзыва." }, 400); }
  const carrierId = Number(body.carrierId);
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";
  const cleanliness = Number(body.cleanliness);
  const driving = Number(body.driving);
  const politeness = Number(body.politeness);
  const punctuality = Number(body.punctuality);
  if (!Number.isSafeInteger(carrierId) || carrierId < 1 || comment.length < 10 || comment.length > 2000 ||
    ![cleanliness, driving, politeness, punctuality].every((x) => Number.isInteger(x) && x >= 1 && x <= 5)) {
    return json({ error: "Поставьте оценки от 1 до 5 и напишите комментарий от 10 символов." }, 400);
  }
  const [carrier] = await db.select().from(catalogEntries).where(and(eq(catalogEntries.id, carrierId), eq(catalogEntries.hidden, 0))).limit(1);
  if (!carrier) return json({ error: "Перевозчик не найден." }, 404);
  try {
    await db.insert(carrierReviews).values({ carrierId, customerId: me.id, cleanliness, driving, politeness, punctuality, comment })
      .onConflictDoUpdate({ target: [carrierReviews.customerId, carrierReviews.carrierId],
        set: { cleanliness, driving, politeness, punctuality, comment, updatedAt: new Date() } });
    return json({ ok: true });
  } catch { return json({ error: "Не удалось сохранить отзыв." }, 500); }
}

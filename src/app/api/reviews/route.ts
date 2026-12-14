import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierReviews, catalogEntries, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const carrierId = Number(new URL(request.url).searchParams.get("carrierId"));
  if (!Number.isSafeInteger(carrierId) || carrierId < 1) {
    return json({ error: "Укажите перевозчика." }, 400);
  }
  const me = await getCurrentUser();
  const entries = await db
    .select({ id: catalogEntries.id })
    .from(catalogEntries)
    .where(and(eq(catalogEntries.id, carrierId), eq(catalogEntries.hidden, 0)))
    .limit(1);
  if (!entries.length) return json({ error: "Перевозчик не найден." }, 404);

  const rows = await db
    .select({
      id: carrierReviews.id,
      name: users.name,
      customerId: carrierReviews.customerId,
      cleanliness: carrierReviews.cleanliness,
      driving: carrierReviews.driving,
      politeness: carrierReviews.politeness,
      punctuality: carrierReviews.punctuality,
      comment: carrierReviews.comment,
      createdAt: carrierReviews.createdAt,
    })
    .from(carrierReviews)
    .innerJoin(users, eq(carrierReviews.customerId, users.id))
    .where(eq(carrierReviews.carrierId, carrierId))
    .orderBy(desc(carrierReviews.createdAt));

  const average = (key: "cleanliness" | "driving" | "politeness" | "punctuality") =>
    rows.length
      ? Math.round(
          (rows.reduce((sum, row) => sum + row[key], 0) / rows.length) * 10,
        ) / 10
      : 0;

  const avgClean = average("cleanliness");
  const avgDriving = average("driving");
  const avgPolite = average("politeness");
  const avgPunctual = average("punctuality");
  const overallAvg = rows.length
    ? Math.round(((avgClean + avgDriving + avgPolite + avgPunctual) / 4) * 10) / 10
    : 0;

  const myRow = rows.find((row) => row.customerId === me?.id);

  return json({
    reviews: rows.map((row) => {
      const overall =
        Math.round(
          ((row.cleanliness + row.driving + row.politeness + row.punctuality) / 4) *
            10,
        ) / 10;
      return {
        id: row.id,
        name: row.name
          .trim()
          .split(/\s+/)
          .map((part, index) => (index ? `${part[0]}.` : part))
          .join(" "),
        cleanliness: row.cleanliness,
        driving: row.driving,
        politeness: row.politeness,
        punctuality: row.punctuality,
        overall,
        comment: row.comment,
        createdAt: row.createdAt.toISOString(),
        isMine: row.customerId === me?.id,
      };
    }),
    averages: {
      cleanliness: avgClean,
      driving: avgDriving,
      politeness: avgPolite,
      punctuality: avgPunctual,
      overall: overallAvg,
    },
    count: rows.length,
    canReview: me?.role === "customer",
    userRole: me?.role ?? null,
    isLoggedIn: Boolean(me),
    myReview: myRow?.id ?? null,
    myReviewData: myRow
      ? {
          cleanliness: myRow.cleanliness,
          driving: myRow.driving,
          politeness: myRow.politeness,
          punctuality: myRow.punctuality,
          comment: myRow.comment,
        }
      : null,
  });
}

export async function POST(request: Request) {
  const me = await getCurrentUser();
  if (!me) {
    return json({ error: "Для отзыва войдите в аккаунт заказчика." }, 401);
  }
  if (me.role !== "customer") {
    return json({ error: "Оценку может оставить только заказчик." }, 403);
  }
  if (Number(request.headers.get("content-length") || 0) > 6000) {
    return json({ error: "Слишком длинный отзыв." }, 413);
  }
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 6000) return json({ error: "Слишком длинный отзыв." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Проверьте заполнение отзыва." }, 400);
  }

  const carrierId = Number(body.carrierId);
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";
  const cleanliness = Math.round(Number(body.cleanliness));
  const driving = Math.round(Number(body.driving));
  const politeness = Math.round(Number(body.politeness));
  const punctuality = Math.round(Number(body.punctuality));

  const validScores = [cleanliness, driving, politeness, punctuality].every(
    (score) => Number.isInteger(score) && score >= 1 && score <= 5,
  );
  if (!Number.isSafeInteger(carrierId) || carrierId < 1 || !validScores) {
    return json({ error: "Поставьте оценки от 1 до 5 звёзд по всем четырём критериям." }, 400);
  }
  if (comment.length > 2000) {
    return json({ error: "Длина отзыва не должна превышать 2000 символов." }, 400);
  }

  const [carrier] = await db
    .select()
    .from(catalogEntries)
    .where(and(eq(catalogEntries.id, carrierId), eq(catalogEntries.hidden, 0)))
    .limit(1);
  if (!carrier) return json({ error: "Перевозчик не найден." }, 404);

  try {
    await db
      .insert(carrierReviews)
      .values({
        carrierId,
        customerId: me.id,
        cleanliness,
        driving,
        politeness,
        punctuality,
        comment,
      })
      .onConflictDoUpdate({
        target: [carrierReviews.customerId, carrierReviews.carrierId],
        set: {
          cleanliness,
          driving,
          politeness,
          punctuality,
          comment,
          updatedAt: new Date(),
        },
      });
    return json({ ok: true, message: "Спасибо! Ваша оценка и отзыв сохранены." });
  } catch {
    return json({ error: "Не удалось сохранить отзыв. Попробуйте позже." }, 500);
  }
}

export async function DELETE(request: Request) {
  const me = await getCurrentUser();
  if (!me) {
    return json({ error: "Для удаления отзыва войдите в аккаунт заказчика." }, 401);
  }
  if (me.role !== "customer") {
    return json({ error: "Удалять отзывы могут только заказчики." }, 403);
  }
  try {
    const raw = await request.text();
    const body = (JSON.parse(raw || "{}")) as Record<string, unknown>;
    const carrierId = Number(body.carrierId);
    if (!Number.isSafeInteger(carrierId) || carrierId < 1) {
      return json({ error: "Укажите перевозчика." }, 400);
    }
    await db
      .delete(carrierReviews)
      .where(
        and(
          eq(carrierReviews.customerId, me.id),
          eq(carrierReviews.carrierId, carrierId),
        ),
      );
    return json({ ok: true, message: "Ваш отзыв удалён." });
  } catch {
    return json({ error: "Не удалось удалить отзыв." }, 500);
  }
}

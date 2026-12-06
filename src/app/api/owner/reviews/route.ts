import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierReviews, catalogEntries, users } from "@/db/schema";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  const rows = await db.select({ id: carrierReviews.id, carrierName: catalogEntries.data,
    author: users.name, cleanliness: carrierReviews.cleanliness, driving: carrierReviews.driving,
    politeness: carrierReviews.politeness, punctuality: carrierReviews.punctuality,
    comment: carrierReviews.comment, createdAt: carrierReviews.createdAt })
    .from(carrierReviews).innerJoin(catalogEntries, eq(carrierReviews.carrierId, catalogEntries.id))
    .innerJoin(users, eq(carrierReviews.customerId, users.id));
  return json({ reviews: rows.map((row) => ({ ...row, carrierName: row.carrierName.name, createdAt: row.createdAt.toISOString() })) });
}

export async function DELETE(request: Request) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const { id } = await request.json();
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Неверный отзыв." }, 400);
    await db.delete(carrierReviews).where(eq(carrierReviews.id, id));
    return json({ ok: true });
  } catch { return json({ error: "Не удалось удалить отзыв." }, 400); }
}

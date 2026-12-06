import { eq } from "drizzle-orm";
import { db } from "@/db";
import { catalogEntries } from "@/db/schema";
import { seedCatalog } from "@/lib/catalog-store";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const json = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  await seedCatalog();
  const entries = await db.select().from(catalogEntries);
  return json({ entries: entries.map((entry) => ({ id: entry.id, name: entry.data.name, model: entry.data.model, image: entry.data.image, hidden: Boolean(entry.hidden), demo: entry.data.demo })) });
}

export async function DELETE(request: Request) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const { id } = await request.json();
    if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Неверная компания." }, 400);
    const [entry] = await db.select().from(catalogEntries).where(eq(catalogEntries.id, id)).limit(1);
    if (!entry) return json({ error: "Компания не найдена." }, 404);
    await db.update(catalogEntries).set({ hidden: 1 }).where(eq(catalogEntries.id, id));
    return json({ ok: true });
  } catch { return json({ error: "Не удалось удалить компанию." }, 400); }
}

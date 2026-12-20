import { db } from "@/db";
import { routeTenders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasConsent, hasPublicationConsent, recordConsent } from "@/lib/consent";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch { return json({ error: "Некорректные данные." }, 400); }

  const str = (key: string, max = 300) =>
    typeof body[key] === "string" ? body[key].trim().slice(0, max) : "";

  const origin = str("origin", 180);
  const destination = str("destination", 180);
  const tripDate = str("date", 20);
  const tripTime = str("time", 10) || "09:00";
  const passengers = Math.min(200, Math.max(1, Number(body.passengers) || 1));
  const isChildrenTrip = Boolean(body.isChildrenTrip);
  const rawBudget = Number(body.targetBudget);
  const targetBudget = Number.isInteger(rawBudget) && rawBudget >= 100 ? rawBudget : null;
  const contactName = str("contactName", 120);
  const phone = str("phone", 40);
  const email = str("email", 254);
  const organization = str("organization", 150);
  const notes = str("notes", 1500);

  if (!hasConsent(body) || !hasPublicationConsent(body)) {
    return json({ error: "Отметьте согласие на обработку персональных данных, с Политикой конфиденциальности и на публикацию маршрута." }, 400);
  }
  if (!origin || !destination || !contactName || !phone) {
    return json({ error: "Заполните маршрут, имя и телефон." }, 400);
  }

  try {
    const user = await getCurrentUser();
    const [created] = await db.insert(routeTenders).values({
      customerUserId: user?.id || null,
      origin,
      destination,
      tripDate,
      tripTime,
      passengers,
      isChildrenTrip,
      targetBudget,
      contactName,
      phone,
      email,
      organization,
      notes,
      status: "open",
    }).returning();
    await recordConsent(request, "tender", { userId: user?.id, email: email || user?.email }, ["tender_publication"]);
    return json({ ok: true, id: created.id }, 201);
  } catch {
    return json({ error: "Не удалось разместить заявку на бирже." }, 500);
  }
}

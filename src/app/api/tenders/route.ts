import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { carrierProfiles, routeTenders, users } from "@/db/schema";
import { activePlans } from "@/lib/carrier-trust";
import { carrierDealsLink, notify } from "@/lib/order-chat";
import { PLANS } from "@/lib/plans";
import { normalizeCityKey } from "@/lib/types";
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
    if(body.fromDesk && user?.role!=="customer")return json({error:"Войдите в кабинет заказчика."},403);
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
    after(() => alertCarriers(created.id, origin, destination, tripDate, passengers, isChildrenTrip, targetBudget));
    return json({ ok: true, id: created.id }, 201);
  } catch {
    return json({ error: "Не удалось разместить заявку на бирже." }, 500);
  }
}

/** Instant e-mail about a new tender to carriers on Business/Premium plans working in its cities (like ATI route alerts). */
async function alertCarriers(id: number, origin: string, destination: string, tripDate: string, passengers: number, children: boolean, budget: number | null) {
  try {
    const keys = new Set([normalizeCityKey(origin), normalizeCityKey(destination)].filter(Boolean));
    if (!keys.size) return;
    const profiles = await db.select({ userId: carrierProfiles.userId, cities: carrierProfiles.cities, childrenAllowed: carrierProfiles.childrenAllowed, email: users.email })
      .from(carrierProfiles).innerJoin(users, eq(users.id, carrierProfiles.userId))
      .where(and(eq(carrierProfiles.status, "approved"), eq(carrierProfiles.notifyTenders, true)));
    const matching = profiles.filter((p) => (!children || p.childrenAllowed) && (p.cities || []).some((c) => keys.has(normalizeCityKey(c))));
    if (!matching.length) return;
    const plans = await activePlans(matching.map((p) => p.userId));
    const recipients = matching.filter((p) => PLANS[plans.get(p.userId) ?? "base"].tenderAlerts).slice(0, 300);
    const lines = [
      "На бирже TransPort появилась новая заявка в ваших городах:",
      `${origin} → ${destination}`,
      `Дата: ${tripDate || "по согласованию"} · пассажиров: ${passengers}${children ? " · детская перевозка" : ""}`,
      budget ? `Бюджет заказчика: ${new Intl.NumberFormat("ru-RU").format(budget)} ₽` : "",
      "",
      "Откликнитесь первыми — заказчик выбирает из первых предложений.",
      `Открыть биржу заказов: ${carrierDealsLink()}`,
      "",
      "Отключить такие письма можно во вкладке «Биржа заказов» в кабинете перевозчика.",
    ].filter((l, i) => l !== "" || i > 3);
    for (const r of recipients) await notify(r.email, `Новая заявка на бирже: ${origin} → ${destination}`, lines);
    if (recipients.length) console.log(`[tenders] alert for tender #${id} sent to ${recipients.length} carrier(s)`);
  } catch {
    console.error("[tenders] Could not send new tender alerts.");
  }
}

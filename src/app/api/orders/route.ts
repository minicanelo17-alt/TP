import { and, desc, eq, inArray } from "drizzle-orm";
import { publicCompanies } from "@/lib/return-catalog";
import { db,pool } from "@/db";
import { carrierOrderMessages, carrierOrders, carrierReviews, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { carrierDealsLink, dealNumber, notify, tripDayReached, withConversation } from "@/lib/order-chat";
import { getShared } from "@/lib/platform-store";
import { hasConsent, hasPublicationConsent, recordConsent } from "@/lib/consent";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Customer's own deals with the full conversation and attached documents.
 * `?summary=1` returns only deals that need the customer's attention (confirm the trip, rate the carrier).
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return json({ error: "Войдите в аккаунт заказчика." }, 401);
  if (user.role !== "customer") return json({ error: "Раздел доступен заказчикам." }, 403);
  try {
    const one=Number(new URL(request.url).searchParams.get("id"));
    const orders = await db.select().from(carrierOrders)
      .where(and(eq(carrierOrders.customerUserId, user.id),one?eq(carrierOrders.id,one):undefined))
      .orderBy(desc(carrierOrders.updatedAt)).limit(100);
    const carrierIds = [...new Set(orders.map((o) => o.carrierId))];
    const reviewed = new Set(carrierIds.length
      ? (await db.select({ carrierId: carrierReviews.carrierId }).from(carrierReviews)
        .where(and(eq(carrierReviews.customerId, user.id), inArray(carrierReviews.carrierId, carrierIds)))).map((r) => r.carrierId)
      : []);
    // The deal keeps offering confirmation even after a reported problem (it may be resolved later)…
    const needsConfirm = (o: typeof orders[number]) =>
      (o.status === "approved" || o.status === "paid") && Boolean(o.carrierCompletedAt || tripDayReached(o.tripDate));
    type Attention = { orderId: number; carrierId: number; carrierName: string; kind: "rate" | "confirm" };
    const attention = orders.flatMap((o): Attention[] =>
      o.status === "completed" && !reviewed.has(o.carrierId) ? [{ orderId: o.id, carrierId: o.carrierId, carrierName: o.carrierName, kind: "rate" }]
        // …but the home reminder is not shown while a problem is open.
        : needsConfirm(o) && !o.customerIssueAt ? [{ orderId: o.id, carrierId: o.carrierId, carrierName: o.carrierName, kind: "confirm" }] : []);
    if (new URL(request.url).searchParams.get("summary") === "1") return json({ attention });
    const deals = await withConversation(orders);
    return json({
      orders: deals.map((d) => ({ ...d, reviewed: reviewed.has(d.carrierId), needsConfirm: needsConfirm(orders.find((o) => o.id === d.id)!) })),
      attention,
    });
  } catch {
    return json({ error: "Не удалось загрузить заявки." }, 500);
  }
}

export async function POST(request: Request) {
  // A deal needs an account: otherwise the carrier's invoice and replies cannot reach the customer.
  const me = await getCurrentUser();
  if (!me) return json({ error: "Чтобы отправить заявку и получить счёт, войдите в аккаунт заказчика." }, 401);
  if (me.role !== "customer") return json({ error: "Заявки отправляют заказчики. Войдите в аккаунт заказчика." }, 403);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch { return json({ error: "Некорректные данные." }, 400); }

  const str = (key: string, max = 300) =>
    typeof body[key] === "string" ? body[key].trim().slice(0, max) : "";

  const carrierId = Number(body.carrierId);
  const origin = str("origin", 180);
  const destination = str("destination", 180);
  const tripDate = str("date", 20);
  const tripTime = str("time", 10) || "09:00";
  const passengers = Math.min(200, Math.max(1, Number(body.passengers) || 1));
  const contactName = str("contactName", 120);
  const phone = str("phone", 40);
  const email = str("email", 254);
  const organization = str("organization", 150);
  const notes = str("notes", 1500);
  const isChildrenTrip = Boolean(body.isChildrenTrip);

  if (!hasConsent(body) || !hasPublicationConsent(body)) {
    return json({ error: "Отметьте согласие на обработку персональных данных, с Политикой конфиденциальности и на передачу контактов перевозчику." }, 400);
  }
  if (!Number.isInteger(carrierId) || carrierId < 1 || !origin || !destination || !contactName || !phone) {
    return json({ error: "Заполните маршрут, имя и телефон." }, 400);
  }

  try {
    const shared = body.fromDesk ? null : await getShared();
    const user = me;
    const card = body.fromDesk ? (await pool.query(`SELECT user_id AS "ownerUserId",company_name AS name,unavailable_dates AS "unavailableDates",0 AS price FROM (${publicCompanies}) p WHERE card=$1 AND (NOT $2::boolean OR children_allowed)`,[carrierId,isChildrenTrip])).rows[0]:shared?.carriers.find((c) => c.id === carrierId);
    if(body.fromDesk && (!card?.ownerUserId || !tripDate || !(Date.parse(tripDate+"T"+tripTime+":00+03:00")>Date.now())))return json({error:"Проверьте перевозчика и дату поездки."},409);
    const busyDates = Array.isArray(card?.unavailableDates) ? card.unavailableDates.map(String) : [];
    if (tripDate && busyDates.includes(tripDate)) {
      return json({ error: "Перевозчик отметил эту дату как занятую. Выберите другую дату или другого перевозчика." }, 409);
    }
    const carrierUserId = typeof card?.ownerUserId === "string" ? card.ownerUserId : null;
    const carrierName = card?.name || `Перевозчик #${carrierId}`;

    const [created] = await db.insert(carrierOrders).values({
      carrierUserId,
      carrierId,
      carrierName,
      customerUserId: user?.id || null,
      origin,
      destination,
      tripDate,
      tripTime,
      passengers,
      contactName,
      phone,
      email: email || user.email,
      organization,
      notes,
      isChildrenTrip,
      status: "pending",
      amount: typeof card?.price === "number" ? card.price : 0,
    }).returning();

    const summary = [
      `Новая заявка: ${origin} → ${destination}`,
      `Дата: ${tripDate} в ${tripTime} · Пассажиров: ${passengers}${isChildrenTrip ? " · Детская перевозка (ОПГД)" : ""}`,
      organization ? `Организация: ${organization}` : "",
      notes ? `Комментарий: ${notes}` : "",
    ].filter(Boolean).join("\n");

    await db.insert(carrierOrderMessages).values({
      orderId: created.id,
      senderRole: "customer",
      senderName: contactName,
      body: summary,
    });

    await recordConsent(request, "booking", { userId: user.id, email: user.email }, ["contacts_to_carrier"]);

    if (carrierUserId) {
      const [carrier] = await db.select({ email: users.email }).from(users).where(eq(users.id, carrierUserId)).limit(1);
      await notify(carrier?.email, `Новая заявка ${dealNumber(created.id)}: ${origin} → ${destination}`, [
        "Здравствуйте!",
        `На TransPort поступила новая заявка ${dealNumber(created.id)}.`,
        `Маршрут: ${origin} → ${destination}`,
        `Дата: ${tripDate} в ${tripTime}, пассажиров: ${passengers}`,
        "",
        `Ответить и выставить счёт: ${carrierDealsLink()}`,
      ]);
    }

    return json({ ok: true, id: created.id, carrierConnected: Boolean(carrierUserId) }, 201);
  } catch {
    return json({ error: "Не удалось сохранить заявку." }, 500);
  }
}

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrderMessages, carrierOrders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getShared } from "@/lib/platform-store";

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

  if (!Number.isInteger(carrierId) || carrierId < 1 || !origin || !destination || !contactName || !phone) {
    return json({ error: "Заполните маршрут, имя и телефон." }, 400);
  }

  try {
    const [shared, user] = await Promise.all([getShared(), getCurrentUser()]);
    const card = shared.carriers.find((c) => c.id === carrierId);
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
      email,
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

    return json({ ok: true, id: created.id }, 201);
  } catch {
    return json({ error: "Не удалось сохранить заявку." }, 500);
  }
}

export async function PATCH(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Некорректные данные." }, 400);
  }

  const orderId = Number(body.orderId || body.id);
  const action = typeof body.action === "string" ? body.action : "";
  if (!Number.isInteger(orderId) || orderId < 1) {
    return json({ error: "Неверный номер заявки." }, 400);
  }

  try {
    const user = await getCurrentUser();
    const [order] = await db
      .select()
      .from(carrierOrders)
      .where(eq(carrierOrders.id, orderId))
      .limit(1);

    if (!order) return json({ error: "Заявка не найдена." }, 404);

    if (action === "complete" || action === "completeTrip") {
      await db
        .update(carrierOrders)
        .set({ status: "completed", completedAt: new Date(), updatedAt: new Date() })
        .where(eq(carrierOrders.id, order.id));

      await db.insert(carrierOrderMessages).values({
        orderId: order.id,
        senderRole: "customer",
        senderName: user?.name || order.contactName || "Заказчик",
        body: "✓ Заказчик подтвердил успешное завершение поездки. Рейс выполнен, сделка успешно закрыта!",
      });

      return json({ ok: true, status: "completed", carrierId: order.carrierId });
    }

    if (action === "cancel" || action === "cancelTrip") {
      const reasonStr = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "Отменена заказчиком в чате сделки";
      await db
        .update(carrierOrders)
        .set({ status: "cancelled", cancelReason: reasonStr, updatedAt: new Date() })
        .where(eq(carrierOrders.id, order.id));

      await db.insert(carrierOrderMessages).values({
        orderId: order.id,
        senderRole: "customer",
        senderName: user?.name || order.contactName || "Заказчик",
        body: `✕ Заказчик отменил заявку${reasonStr ? `: ${reasonStr}` : "."}`,
      });

      return json({ ok: true, status: "cancelled" });
    }

    return json({ error: "Неизвестное действие." }, 400);
  } catch {
    return json({ error: "Не удалось обновить статус заявки." }, 500);
  }
}

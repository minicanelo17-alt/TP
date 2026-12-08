import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrderMessages, carrierOrders, carrierProfiles } from "@/db/schema";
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
    const orders = await db.select().from(carrierOrders)
      .where(eq(carrierOrders.carrierUserId, user.id))
      .orderBy(desc(carrierOrders.updatedAt))
      .limit(100);
    const ids = orders.map((o) => o.id);
    const messages = ids.length
      ? await db.select().from(carrierOrderMessages)
          .where(inArray(carrierOrderMessages.orderId, ids))
          .orderBy(asc(carrierOrderMessages.createdAt))
      : [];
    return json({
      orders: orders.map((o) => ({
        ...o,
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
        messages: messages.filter((m) => m.orderId === o.id).map((m) => ({
          ...m,
          createdAt: m.createdAt.toISOString(),
        })),
      })),
    });
  } catch {
    return json({ error: "Не удалось загрузить входящие заявки." }, 500);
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

  const orderId = Number(body.orderId);
  const action = typeof body.action === "string" ? body.action : "message";
  if (!Number.isInteger(orderId) || orderId < 1) return json({ error: "Неверная заявка." }, 400);

  try {
    const [order] = await db.select().from(carrierOrders)
      .where(and(eq(carrierOrders.id, orderId), eq(carrierOrders.carrierUserId, user.id)))
      .limit(1);
    if (!order) return json({ error: "Заявка не найдена." }, 404);

    const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
    const senderName = profile?.companyName || user.companyName || user.name;

    if (action === "message") {
      const text = typeof body.body === "string" ? body.body.trim().slice(0, 2000) : "";
      const offerAmount = body.offerAmount ? Number(body.offerAmount) : null;
      const offerPaymentUrl = typeof body.offerPaymentUrl === "string" ? body.offerPaymentUrl.trim().slice(0, 500) : null;
      const offerRequisites = typeof body.offerRequisites === "string" ? body.offerRequisites.trim().slice(0, 500) : null;
      if (!text && !offerAmount) return json({ error: "Введите сообщение или сумму предложения." }, 400);
      if (offerAmount !== null && (!Number.isInteger(offerAmount) || offerAmount < 100 || offerAmount > 50_000_000)) {
        return json({ error: "Укажите корректную сумму в рублях." }, 400);
      }

      await db.insert(carrierOrderMessages).values({
        orderId: order.id,
        senderRole: "carrier",
        senderName,
        body: text || `Выставлено предложение на сумму ${new Intl.NumberFormat("ru-RU").format(offerAmount!)} ₽`,
        offerAmount: offerAmount || null,
        offerPaymentUrl: offerPaymentUrl || null,
        offerRequisites: offerRequisites || null,
      });

      const nextStatus = offerAmount ? "approved" : order.status;
      await db.update(carrierOrders)
        .set({
          amount: offerAmount ?? order.amount,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(carrierOrders.id, order.id));
      return json({ ok: true });
    }

    if (action === "status") {
      const status = body.status;
      if (status !== "approved" && status !== "paid" && status !== "declined" && status !== "pending") {
        return json({ error: "Неверный статус заявки." }, 400);
      }
      const statusText: Record<string, string> = {
        approved: "Перевозчик подтвердил заявку и выставил счёт.",
        paid: "Перевозчик отметил заявку как оплаченную.",
        declined: "Перевозчик отклонил заявку.",
        pending: "Заявка возвращена в работу.",
      };
      await db.update(carrierOrders).set({ status, updatedAt: new Date() }).where(eq(carrierOrders.id, order.id));
      await db.insert(carrierOrderMessages).values({
        orderId: order.id,
        senderRole: "system",
        senderName: "TransPort",
        body: statusText[status],
      });
      return json({ ok: true });
    }

    return json({ error: "Неизвестное действие." }, 400);
  } catch {
    return json({ error: "Не удалось обновить заявку." }, 500);
  }
}

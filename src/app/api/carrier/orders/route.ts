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
      const offerRequisites = typeof body.offerRequisites === "string" ? body.offerRequisites.trim().slice(0, 1000) : null;
      const offerPurpose = typeof body.offerPurpose === "string" ? body.offerPurpose.trim().slice(0, 500) : null;
      const offerVat = typeof body.offerVat === "string" ? body.offerVat.trim().slice(0, 100) : null;

      let attachmentName: string | null = null;
      let attachmentUrl: string | null = null;
      let attachmentMime: string | null = null;
      let attachmentSize: number | null = null;

      if (typeof body.attachmentUrl === "string" && body.attachmentUrl.length > 0) {
        const rawUrl = body.attachmentUrl.trim();
        if ((rawUrl.startsWith("data:") || rawUrl.startsWith("https://")) && rawUrl.length <= 15_000_000) {
          attachmentUrl = rawUrl;
          attachmentName = typeof body.attachmentName === "string" ? body.attachmentName.trim().slice(0, 255) : "document";
          attachmentMime = typeof body.attachmentMime === "string" ? body.attachmentMime.trim().slice(0, 100) : "application/octet-stream";
          attachmentSize = typeof body.attachmentSize === "number" && Number.isInteger(body.attachmentSize) ? body.attachmentSize : null;
        }
      }

      if (!text && !offerAmount && !attachmentUrl) {
        return json({ error: "Введите сообщение, сумму предложения или прикрепите документ." }, 400);
      }
      if (offerAmount !== null && (!Number.isInteger(offerAmount) || offerAmount < 100 || offerAmount > 50_000_000)) {
        return json({ error: "Укажите корректную сумму в рублях." }, 400);
      }

      await db.insert(carrierOrderMessages).values({
        orderId: order.id,
        senderRole: "carrier",
        senderName,
        body: text || (offerAmount ? `Выставлен счёт на сумму ${new Intl.NumberFormat("ru-RU").format(offerAmount)} ₽` : `Прикреплён документ: ${attachmentName || "файл"}`),
        offerAmount: offerAmount || null,
        offerPaymentUrl: offerPaymentUrl || null,
        offerRequisites: offerRequisites || null,
        offerPurpose: offerPurpose || null,
        offerVat: offerVat || null,
        attachmentName: attachmentName || null,
        attachmentUrl: attachmentUrl || null,
        attachmentMime: attachmentMime || null,
        attachmentSize: attachmentSize || null,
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
      if (
        status !== "approved" &&
        status !== "paid" &&
        status !== "completed" &&
        status !== "declined" &&
        status !== "pending"
      ) {
        return json({ error: "Неверный статус заявки." }, 400);
      }
      const reasonStr = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
      const statusText: Record<string, string> = {
        approved: "Перевозчик подтвердил заявку и выставил счёт.",
        paid: "Перевозчик отметил заявку как оплаченную.",
        completed: "🏁 Перевозчик отметил поездку как успешно выполненную. Заказчику отправлено уведомление для подтверждения и оценки качества.",
        declined: reasonStr ? `Перевозчик отклонил заявку: ${reasonStr}` : "Перевозчик отклонил заявку.",
        pending: "Заявка возвращена в работу.",
      };
      await db
        .update(carrierOrders)
        .set({
          status,
          declineReason: status === "declined" ? (reasonStr || "Отклонено перевозчиком в чате сделки") : null,
          completedAt: status === "completed" ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(carrierOrders.id, order.id));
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

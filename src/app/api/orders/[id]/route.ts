import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrderMessages, carrierOrders, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { carrierDealsLink, dealNumber, notify, readOrderRequest, reviewLink, saveFiles, tripDayReached, UploadError } from "@/lib/order-chat";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Customer actions in their own deal: message (with files), report payment (with receipt), cancel. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me) return json({ error: "Войдите в аккаунт заказчика." }, 401);
  if (me.role !== "customer") return json({ error: "Действие доступно заказчику." }, 403);
  const orderId = Number((await params).id);
  if (!Number.isSafeInteger(orderId) || orderId < 1) return json({ error: "Неверная заявка." }, 400);

  let fields: Record<string, unknown>;
  let files: Awaited<ReturnType<typeof readOrderRequest>>["files"];
  try {
    ({ fields, files } = await readOrderRequest(request));
  } catch (cause) {
    return json({ error: cause instanceof UploadError ? cause.message : "Некорректные данные." }, 400);
  }
  const action = typeof fields.action === "string" ? fields.action : "message";
  const text = typeof fields.body === "string" ? fields.body.trim().slice(0, 2000) : "";

  try {
    const [order] = await db.select().from(carrierOrders)
      .where(and(eq(carrierOrders.id, orderId), eq(carrierOrders.customerUserId, me.id))).limit(1);
    if (!order) return json({ error: "Заявка не найдена." }, 404);
    if (order.status === "declined" || order.status === "cancelled") {
      return json({ error: "Сделка закрыта. Создайте новую заявку." }, 409);
    }
    const [carrier] = order.carrierUserId
      ? await db.select({ email: users.email }).from(users).where(eq(users.id, order.carrierUserId)).limit(1)
      : [];
    const deal = dealNumber(order.id);

    if (action === "message") {
      if (!text && !files.length) return json({ error: "Напишите сообщение или приложите файл." }, 400);
      const [message] = await db.insert(carrierOrderMessages).values({
        orderId: order.id, senderRole: "customer", senderName: order.contactName || me.name,
        body: text || (files.length === 1 ? `Файл: ${files[0].fileName}` : `Файлы: ${files.length} шт.`),
      }).returning({ id: carrierOrderMessages.id });
      await saveFiles(order.id, message.id, "customer", files);
      await db.update(carrierOrders).set({ updatedAt: new Date() }).where(eq(carrierOrders.id, order.id));
      if (files.length) {
        await notify(carrier?.email, `Заказчик прислал документы по сделке ${deal}`, [
          `Заказчик ${order.contactName} приложил файлы к сделке ${deal} (${order.origin} → ${order.destination}).`,
          `Открыть чат: ${carrierDealsLink()}`,
        ]);
      }
      return json({ ok: true });
    }

    if (action === "confirmTrip") {
      if (order.status === "completed") return json({ error: "Сделка уже завершена." }, 409);
      if (order.status !== "approved" && order.status !== "paid") {
        return json({ error: "Подтвердить поездку можно после того, как перевозчик подтвердил заявку." }, 409);
      }
      if (!order.carrierCompletedAt && !tripDayReached(order.tripDate)) {
        return json({ error: `Подтвердить поездку можно в день поездки (${order.tripDate}) или после.` }, 409);
      }
      const now = new Date();
      await db.update(carrierOrders).set({ status: "completed", completedAt: now, customerIssueAt: null, updatedAt: now })
        .where(eq(carrierOrders.id, order.id));
      await db.insert(carrierOrderMessages).values({
        orderId: order.id, senderRole: "system", senderName: "TransPort",
        body: ["Заказчик подтвердил, что поездка состоялась. Сделка завершена.", text ? `Комментарий: ${text}` : ""].filter(Boolean).join("\n"),
      });
      await notify(carrier?.email, `Сделка ${deal} завершена`, [
        `Заказчик ${order.contactName} подтвердил, что поездка ${order.origin} → ${order.destination} (${order.tripDate}) состоялась.`,
        "Спасибо за работу! Заказчику предложено оценить вашу компанию.",
        `Открыть сделку: ${carrierDealsLink()}`,
      ]);
      await notify(me.email, `Как прошла поездка с ${order.carrierName}?`, [
        "Здравствуйте!",
        `Спасибо, что подтвердили поездку ${order.origin} → ${order.destination}.`,
        `Пожалуйста, оцените перевозчика «${order.carrierName}»: чистоту, вождение, вежливость и пунктуальность. Это займёт минуту и поможет другим заказчикам.`,
        `Оценить: ${reviewLink(order.carrierId)}`,
      ]);
      return json({ ok: true, carrierId: order.carrierId });
    }

    if (action === "reportIssue") {
      if (order.status === "completed") return json({ error: "Сделка уже завершена. Напишите перевозчику в чате." }, 409);
      if (text.length < 10) return json({ error: "Опишите, что произошло (не меньше 10 символов)." }, 400);
      const now = new Date();
      const [message] = await db.insert(carrierOrderMessages).values({
        orderId: order.id, senderRole: "customer", senderName: order.contactName || me.name,
        body: `Заказчик сообщил о проблеме с поездкой:\n${text}`,
      }).returning({ id: carrierOrderMessages.id });
      await saveFiles(order.id, message.id, "customer", files);
      await db.update(carrierOrders).set({ customerIssueAt: now, updatedAt: now }).where(eq(carrierOrders.id, order.id));
      await notify(carrier?.email, `Заказчик сообщил о проблеме по сделке ${deal}`, [
        `Заказчик ${order.contactName} сообщил о проблеме с поездкой ${order.origin} → ${order.destination} (${order.tripDate}):`,
        text,
        "Свяжитесь с заказчиком в чате сделки, чтобы решить вопрос.",
        `Открыть сделку: ${carrierDealsLink()}`,
      ]);
      return json({ ok: true });
    }

    if (action === "reportPaid") {
      if (order.status === "paid" || order.status === "completed") return json({ error: "Перевозчик уже подтвердил оплату." }, 409);
      if (!order.amount) return json({ error: "Перевозчик ещё не выставил счёт." }, 409);
      const [message] = await db.insert(carrierOrderMessages).values({
        orderId: order.id, senderRole: "customer", senderName: order.contactName || me.name,
        body: ["Заказчик сообщил об оплате счёта.", text].filter(Boolean).join("\n"),
      }).returning({ id: carrierOrderMessages.id });
      await saveFiles(order.id, message.id, "customer", files);
      await db.update(carrierOrders).set({ customerReportedPaidAt: new Date(), updatedAt: new Date() }).where(eq(carrierOrders.id, order.id));
      await notify(carrier?.email, `Заказчик оплатил сделку ${deal}`, [
        `Заказчик ${order.contactName} сообщил об оплате сделки ${deal} на сумму ${new Intl.NumberFormat("ru-RU").format(order.amount)} ₽.`,
        files.length ? "К сообщению приложено подтверждение оплаты." : "",
        "Проверьте поступление и нажмите «Отметить оплаченной».",
        `Открыть сделку: ${carrierDealsLink()}`,
      ].filter(Boolean));
      return json({ ok: true });
    }

    if (action === "cancel") {
      if (order.status === "paid" || order.status === "completed") return json({ error: "Оплаченную или завершённую сделку отменяйте по договорённости с перевозчиком в чате." }, 409);
      await db.update(carrierOrders).set({ status: "cancelled", updatedAt: new Date() }).where(eq(carrierOrders.id, order.id));
      await db.insert(carrierOrderMessages).values({
        orderId: order.id, senderRole: "system", senderName: "TransPort",
        body: ["Заказчик отменил заявку.", text].filter(Boolean).join("\n"),
      });
      await notify(carrier?.email, `Заявка ${deal} отменена заказчиком`, [
        `Заказчик ${order.contactName} отменил заявку ${deal} (${order.origin} → ${order.destination}).`,
      ]);
      return json({ ok: true });
    }

    return json({ error: "Неизвестное действие." }, 400);
  } catch (cause) {
    if (cause instanceof UploadError) return json({ error: cause.message }, 400);
    return json({ error: "Не удалось обновить сделку." }, 500);
  }
}

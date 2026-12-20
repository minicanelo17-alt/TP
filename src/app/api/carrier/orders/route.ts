import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrderMessages, carrierOrders, carrierProfiles, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { customerDealsLink, dealNumber, notify, readOrderRequest, saveFiles, tripDayReached, UploadError, withConversation } from "@/lib/order-chat";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const rub = (value: number) => `${new Intl.NumberFormat("ru-RU").format(value)} ₽`;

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
    return json({ orders: await withConversation(orders) });
  } catch {
    return json({ error: "Не удалось загрузить входящие заявки." }, 500);
  }
}

export async function POST(request: Request) {
  const user = await getCarrierUser();
  if (!user) return json({ error: "Войдите как перевозчик." }, 403);
  let body: Record<string, unknown>;
  let files: Awaited<ReturnType<typeof readOrderRequest>>["files"];
  try {
    ({ fields: body, files } = await readOrderRequest(request));
  } catch (cause) {
    return json({ error: cause instanceof UploadError ? cause.message : "Некорректные данные." }, 400);
  }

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
    const [customer] = order.customerUserId
      ? await db.select({ email: users.email }).from(users).where(eq(users.id, order.customerUserId)).limit(1)
      : [];
    const customerEmail = customer?.email || order.email || null;
    const deal = dealNumber(order.id);

    if (action === "message") {
      if (order.status === "cancelled") return json({ error: "Заказчик отменил эту заявку." }, 409);
      const text = typeof body.body === "string" ? body.body.trim().slice(0, 2000) : "";
      const rawAmount = typeof body.offerAmount === "string" || typeof body.offerAmount === "number" ? String(body.offerAmount).trim() : "";
      const offerAmount = rawAmount ? Number(rawAmount) : null;
      const offerPaymentUrl = typeof body.offerPaymentUrl === "string" ? body.offerPaymentUrl.trim().slice(0, 500) : "";
      const offerRequisites = typeof body.offerRequisites === "string" ? body.offerRequisites.trim().slice(0, 1500) : "";
      if (!text && !offerAmount && !files.length) return json({ error: "Введите сообщение, сумму счёта или приложите файл." }, 400);
      if (offerAmount !== null && (!Number.isInteger(offerAmount) || offerAmount < 100 || offerAmount > 50_000_000)) {
        return json({ error: "Укажите сумму счёта целым числом от 100 ₽." }, 400);
      }
      if (offerPaymentUrl && !/^https:\/\/[^\s]+$/i.test(offerPaymentUrl)) {
        return json({ error: "Ссылка на оплату должна начинаться с https://" }, 400);
      }
      if (!offerAmount && (offerPaymentUrl || offerRequisites)) {
        return json({ error: "Чтобы выставить счёт, укажите сумму к оплате." }, 400);
      }

      const [message] = await db.insert(carrierOrderMessages).values({
        orderId: order.id,
        senderRole: "carrier",
        senderName,
        body: text || (offerAmount ? `Выставлен счёт на сумму ${rub(offerAmount)}` : files.length === 1 ? `Файл: ${files[0].fileName}` : `Файлы: ${files.length} шт.`),
        offerAmount: offerAmount || null,
        offerPaymentUrl: offerAmount ? offerPaymentUrl || null : null,
        offerRequisites: offerAmount ? offerRequisites || null : null,
      }).returning({ id: carrierOrderMessages.id });
      await saveFiles(order.id, message.id, "carrier", files);

      await db.update(carrierOrders)
        .set({
          amount: offerAmount ?? order.amount,
          status: offerAmount && order.status === "pending" ? "approved" : order.status,
          // A new invoice supersedes any earlier payment report.
          customerReportedPaidAt: offerAmount ? null : order.customerReportedPaidAt,
          updatedAt: new Date(),
        })
        .where(eq(carrierOrders.id, order.id));

      if (offerAmount) {
        await notify(customerEmail, `Счёт по заявке ${deal}: ${rub(offerAmount)}`, [
          "Здравствуйте!",
          `${senderName} выставил счёт по вашей заявке ${deal} (${order.origin} → ${order.destination}, ${order.tripDate}).`,
          `Сумма к оплате: ${rub(offerAmount)}.`,
          files.length ? `Приложено документов: ${files.length}.` : "",
          "Реквизиты, ссылка на оплату и документы — в чате сделки. Оплата производится напрямую перевозчику.",
          `Открыть сделку: ${customerDealsLink()}`,
        ].filter(Boolean));
      } else if (files.length) {
        await notify(customerEmail, `Перевозчик прислал документы по заявке ${deal}`, [
          `${senderName} приложил файлы к заявке ${deal}.`,
          `Открыть сделку: ${customerDealsLink()}`,
        ]);
      }
      return json({ ok: true });
    }

    if (action === "markCompleted") {
      if (order.status === "completed") return json({ error: "Заказчик уже подтвердил поездку — сделка завершена." }, 409);
      if (order.status !== "approved" && order.status !== "paid") {
        return json({ error: "Отметить рейс выполненным можно в подтверждённой или оплаченной сделке." }, 409);
      }
      if (!tripDayReached(order.tripDate)) return json({ error: `Рейс можно отметить выполненным в день поездки (${order.tripDate}) или после.` }, 409);
      if (order.carrierCompletedAt) return json({ error: "Вы уже отметили рейс. Ждём подтверждения заказчика." }, 409);
      const now = new Date();
      await db.update(carrierOrders).set({ carrierCompletedAt: now, updatedAt: now }).where(eq(carrierOrders.id, order.id));
      await db.insert(carrierOrderMessages).values({
        orderId: order.id, senderRole: "system", senderName: "TransPort",
        body: "Перевозчик отметил рейс как выполненный. Заказчик, подтвердите, пожалуйста, что поездка состоялась.",
      });
      await notify(customerEmail, `Поездка ${order.origin} → ${order.destination} состоялась?`, [
        "Здравствуйте!",
        `${senderName} отметил рейс по заявке ${deal} (${order.tripDate}) как выполненный.`,
        "Пожалуйста, подтвердите, что поездка состоялась, и оцените перевозчика. Если что-то пошло не так — сообщите об этом в сделке.",
        `Открыть сделку: ${customerDealsLink()}`,
      ]);
      return json({ ok: true });
    }

    if (action === "status") {
      const status = body.status;
      if (status !== "approved" && status !== "paid" && status !== "declined" && status !== "pending") {
        return json({ error: "Неверный статус заявки." }, 400);
      }
      if (order.status === "cancelled") return json({ error: "Заказчик отменил эту заявку." }, 409);
      if (order.status === "completed") return json({ error: "Сделка завершена — статус больше не меняется." }, 409);
      const statusText: Record<string, string> = {
        approved: "Перевозчик подтвердил заявку.",
        paid: "Перевозчик подтвердил получение оплаты.",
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
      if (status !== "pending") {
        await notify(customerEmail, `Заявка ${deal}: ${statusText[status].toLowerCase().replace(/\.$/, "")}`, [
          `${senderName}: ${statusText[status]}`,
          `Маршрут: ${order.origin} → ${order.destination}, ${order.tripDate} в ${order.tripTime}.`,
          `Открыть сделку: ${customerDealsLink()}`,
        ]);
      }
      return json({ ok: true });
    }

    return json({ error: "Неизвестное действие." }, 400);
  } catch (cause) {
    if (cause instanceof UploadError) return json({ error: cause.message }, 400);
    return json({ error: "Не удалось обновить заявку." }, 500);
  }
}

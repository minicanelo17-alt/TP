import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  carrierOrderMessages,
  carrierOrders,
  carrierProfiles,
  carrierReviews,
  routeTenders,
  tenderOffers,
  users,
} from "@/db/schema";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

import { sql } from "drizzle-orm";

let orderTablesEnsured = false;
async function ensureOrderTables() {
  if (orderTablesEnsured) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS carrier_orders (
        id serial PRIMARY KEY,
        carrier_user_id uuid,
        carrier_id integer NOT NULL,
        carrier_name text NOT NULL,
        customer_user_id uuid,
        origin text NOT NULL,
        destination text NOT NULL,
        trip_date text NOT NULL,
        trip_time text DEFAULT '09:00' NOT NULL,
        passengers integer NOT NULL,
        contact_name text NOT NULL,
        phone text NOT NULL,
        email text DEFAULT '' NOT NULL,
        organization text DEFAULT '' NOT NULL,
        notes text DEFAULT '' NOT NULL,
        is_children_trip boolean DEFAULT false NOT NULL,
        status text DEFAULT 'pending' NOT NULL,
        amount integer DEFAULT 0 NOT NULL,
        created_at timestamp with time zone DEFAULT now() NOT NULL,
        updated_at timestamp with time zone DEFAULT now() NOT NULL
      );

      ALTER TABLE carrier_orders ADD COLUMN IF NOT EXISTS decline_reason text;
      ALTER TABLE carrier_orders ADD COLUMN IF NOT EXISTS cancel_reason text;
      ALTER TABLE carrier_orders ADD COLUMN IF NOT EXISTS customer_reported_paid_at timestamp with time zone;
      ALTER TABLE carrier_orders ADD COLUMN IF NOT EXISTS carrier_completed_at timestamp with time zone;
      ALTER TABLE carrier_orders ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;
      ALTER TABLE carrier_orders ADD COLUMN IF NOT EXISTS customer_issue_at timestamp with time zone;

      CREATE TABLE IF NOT EXISTS carrier_order_messages (
        id serial PRIMARY KEY,
        order_id integer NOT NULL,
        sender_role text NOT NULL,
        sender_name text NOT NULL,
        body text NOT NULL,
        offer_amount integer,
        offer_payment_url text,
        offer_requisites text,
        offer_purpose text,
        offer_vat text,
        attachment_name text,
        attachment_url text,
        attachment_mime text,
        attachment_size integer,
        created_at timestamp with time zone DEFAULT now() NOT NULL
      );

      ALTER TABLE carrier_order_messages ADD COLUMN IF NOT EXISTS offer_purpose text;
      ALTER TABLE carrier_order_messages ADD COLUMN IF NOT EXISTS offer_vat text;
      ALTER TABLE carrier_order_messages ADD COLUMN IF NOT EXISTS attachment_name text;
      ALTER TABLE carrier_order_messages ADD COLUMN IF NOT EXISTS attachment_url text;
      ALTER TABLE carrier_order_messages ADD COLUMN IF NOT EXISTS attachment_mime text;
      ALTER TABLE carrier_order_messages ADD COLUMN IF NOT EXISTS attachment_size integer;

      CREATE TABLE IF NOT EXISTS route_tenders (
        id serial PRIMARY KEY,
        customer_user_id uuid,
        origin text NOT NULL,
        destination text NOT NULL,
        trip_date text NOT NULL,
        trip_time text DEFAULT '09:00' NOT NULL,
        passengers integer NOT NULL,
        is_children_trip boolean DEFAULT false NOT NULL,
        target_budget integer,
        contact_name text NOT NULL,
        phone text NOT NULL,
        email text DEFAULT '' NOT NULL,
        organization text DEFAULT '' NOT NULL,
        notes text DEFAULT '' NOT NULL,
        status text DEFAULT 'open' NOT NULL,
        created_at timestamp with time zone DEFAULT now() NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tender_offers (
        id serial PRIMARY KEY,
        tender_id integer NOT NULL,
        carrier_user_id uuid NOT NULL,
        carrier_name text NOT NULL,
        vehicle_proposed text NOT NULL,
        price integer NOT NULL,
        comment text DEFAULT '' NOT NULL,
        status text DEFAULT 'pending' NOT NULL,
        created_at timestamp with time zone DEFAULT now() NOT NULL
      );
    `);
    orderTablesEnsured = true;
  } catch (err) {
    console.error("[owner-orders] ensureOrderTables notice:", err);
  }
}

export async function GET() {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);

  await ensureOrderTables();

  try {
    const [orders, allProfiles, tenders, offers, reviews] = await Promise.all([
      db.select().from(carrierOrders).orderBy(desc(carrierOrders.createdAt)).limit(200).catch((e) => {
        console.error("[owner-orders] orders query error:", e);
        return [];
      }),
      db.select().from(carrierProfiles).catch(() => []),
      db.select().from(routeTenders).orderBy(desc(routeTenders.createdAt)).limit(100).catch(() => []),
      db.select().from(tenderOffers).orderBy(desc(tenderOffers.createdAt)).catch(() => []),
      db.select().from(carrierReviews).catch(() => []),
    ]);

    const orderIds = orders.map((o) => o.id);
    const messages = orderIds.length
      ? await db
          .select()
          .from(carrierOrderMessages)
          .where(inArray(carrierOrderMessages.orderId, orderIds))
          .orderBy(asc(carrierOrderMessages.createdAt))
      : [];

    const total = orders.length;
    const completed = orders.filter((o) => o.status === "completed");
    const paid = orders.filter((o) => o.status === "paid");
    const inProgress = orders.filter((o) => o.status === "pending" || o.status === "approved");
    const cancelled = orders.filter((o) => o.status === "cancelled");
    const declined = orders.filter((o) => o.status === "declined");
    const failed = [...cancelled, ...declined];

    const completedRevenueRub = completed.reduce((sum, o) => sum + (o.amount || 0), 0);
    const paidRevenueRub = paid.reduce((sum, o) => sum + (o.amount || 0), 0);
    const lostRevenueRub = failed.reduce((sum, o) => sum + (o.amount || 0), 0);
    const inProgressRevenueRub = inProgress.reduce((sum, o) => sum + (o.amount || 0), 0);
    const successRatePercent = total > 0 ? Math.round((completed.length / total) * 100) : 0;

    const enrichedOrders = orders.map((o) => {
      const orderMsgs = messages.filter((m) => m.orderId === o.id);
      const profile = o.carrierUserId
        ? allProfiles.find((p) => p.userId === o.carrierUserId)
        : null;

      // Find any review by the customer for this carrier
      const matchedReview = o.customerUserId
        ? reviews.find(
            (r) => r.customerId === o.customerUserId && r.carrierId === o.carrierId,
          )
        : null;

      // Infer reason if not explicitly stored
      let reason = o.cancelReason || o.declineReason || null;
      if (!reason && o.status === "declined") {
        const lastDeclineMsg = [...orderMsgs]
          .reverse()
          .find((m) => m.senderRole === "system" && m.body.toLowerCase().includes("отклон"));
        reason = lastDeclineMsg ? lastDeclineMsg.body : "Перевозчик отклонил заявку";
      }
      if (!reason && o.status === "cancelled") {
        const lastCancelMsg = [...orderMsgs]
          .reverse()
          .find((m) => m.body.toLowerCase().includes("отмен"));
        reason = lastCancelMsg ? lastCancelMsg.body : "Заказчик отменил заявку";
      }

      return {
        id: o.id,
        carrierId: o.carrierId,
        carrierName: o.carrierName,
        carrierInn: profile?.inn || null,
        carrierPhone: profile?.phone || null,
        origin: o.origin,
        destination: o.destination,
        tripDate: o.tripDate,
        tripTime: o.tripTime,
        passengers: o.passengers,
        contactName: o.contactName,
        phone: o.phone,
        email: o.email,
        organization: o.organization,
        notes: o.notes,
        isChildrenTrip: o.isChildrenTrip,
        status: o.status,
        declineReason: o.declineReason,
        cancelReason: o.cancelReason,
        failureReason: reason,
        completedAt: o.completedAt?.toISOString() || null,
        amount: o.amount,
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
        messagesCount: orderMsgs.length,
        hasInvoice: orderMsgs.some((m) => m.offerAmount !== null),
        hasAttachment: orderMsgs.some((m) => m.attachmentUrl !== null),
        review: matchedReview
          ? {
              cleanliness: matchedReview.cleanliness,
              driving: matchedReview.driving,
              politeness: matchedReview.politeness,
              punctuality: matchedReview.punctuality,
              overall:
                Math.round(
                  ((matchedReview.cleanliness +
                    matchedReview.driving +
                    matchedReview.politeness +
                    matchedReview.punctuality) /
                    4) *
                    10,
                ) / 10,
              comment: matchedReview.comment,
              createdAt: matchedReview.createdAt.toISOString(),
            }
          : null,
        messages: orderMsgs.map((m) => ({
          id: m.id,
          senderRole: m.senderRole,
          senderName: m.senderName,
          body: m.body,
          offerAmount: m.offerAmount,
          offerVat: m.offerVat,
          offerPaymentUrl: m.offerPaymentUrl,
          offerRequisites: m.offerRequisites,
          offerPurpose: m.offerPurpose,
          attachmentName: m.attachmentName,
          attachmentUrl: m.attachmentUrl,
          attachmentMime: m.attachmentMime,
          attachmentSize: m.attachmentSize,
          createdAt: m.createdAt.toISOString(),
        })),
      };
    });

    const enrichedTenders = tenders.map((t) => {
      const tenderOffersList = offers.filter((off) => off.tenderId === t.id);
      return {
        id: t.id,
        origin: t.origin,
        destination: t.destination,
        tripDate: t.tripDate,
        tripTime: t.tripTime,
        passengers: t.passengers,
        isChildrenTrip: t.isChildrenTrip,
        targetBudget: t.targetBudget,
        contactName: t.contactName,
        phone: t.phone,
        organization: t.organization,
        notes: t.notes,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
        offersCount: tenderOffersList.length,
      };
    });

    return json({
      stats: {
        totalOrders: total,
        completedCount: completed.length,
        paidCount: paid.length,
        inProgressCount: inProgress.length,
        cancelledCount: cancelled.length,
        declinedCount: declined.length,
        failedCount: failed.length,
        completedRevenueRub,
        paidRevenueRub,
        lostRevenueRub,
        inProgressRevenueRub,
        successRatePercent,
        tendersCount: tenders.length,
        openTendersCount: tenders.filter((t) => t.status === "open").length,
      },
      orders: enrichedOrders,
      tenders: enrichedTenders,
    });
  } catch {
    return json({ error: "Не удалось загрузить сделки и историю поездок." }, 500);
  }
}

export async function PATCH(request: Request) {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const orderId = Number(body.id || body.orderId);
    const nextStatus = typeof body.status === "string" ? body.status : "";
    const note = typeof body.note === "string" ? body.note.trim() : "";

    if (!Number.isInteger(orderId) || orderId < 1) {
      return json({ error: "Неверный номер сделки." }, 400);
    }

    const [order] = await db
      .select()
      .from(carrierOrders)
      .where(eq(carrierOrders.id, orderId))
      .limit(1);

    if (!order) return json({ error: "Сделка не найдена." }, 404);

    const updateData: Record<string, unknown> = { updatedAt: new Date() };

    if (
      nextStatus &&
      ["pending", "approved", "paid", "completed", "cancelled", "declined"].includes(nextStatus)
    ) {
      updateData.status = nextStatus;
      if (nextStatus === "completed") {
        updateData.completedAt = new Date();
      } else if (nextStatus === "cancelled") {
        updateData.cancelReason = note || "Отменена администратором площадки";
      } else if (nextStatus === "declined") {
        updateData.declineReason = note || "Отклонена администратором площадки";
      }
    }

    await db.update(carrierOrders).set(updateData).where(eq(carrierOrders.id, order.id));

    if (note) {
      await db.insert(carrierOrderMessages).values({
        orderId: order.id,
        senderRole: "system",
        senderName: "Администратор TransPort",
        body: `Служебная отметка: ${note}`,
      });
    }

    return json({ ok: true, message: "Статус сделки обновлён." });
  } catch {
    return json({ error: "Не удалось обновить сделку." }, 500);
  }
}

export async function DELETE(request: Request) {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const orderId = Number(body.id || body.orderId);
    if (!Number.isInteger(orderId) || orderId < 1) {
      return json({ error: "Неверный номер сделки." }, 400);
    }
    await db.delete(carrierOrders).where(eq(carrierOrders.id, orderId));
    return json({ ok: true, message: "Запись сделки удалена." });
  } catch {
    return json({ error: "Не удалось удалить сделку." }, 500);
  }
}

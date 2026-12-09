import { desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrderMessages, carrierOrders, carrierReviews, orderAttachments, users } from "@/db/schema";
import { todayMoscow, tripDayReached } from "@/lib/order-chat";

export type DealStage =
  | "new" | "invoiced" | "payment_reported" | "paid" | "awaiting_confirmation"
  | "issue" | "completed" | "cancelled" | "declined";

export const STAGE_LABEL: Record<DealStage, string> = {
  new: "Ждёт ответа перевозчика",
  invoiced: "Счёт выставлен",
  payment_reported: "Оплата на проверке",
  paid: "Оплачена",
  awaiting_confirmation: "Ждёт подтверждения поездки",
  issue: "Проблема с поездкой",
  completed: "Поездка состоялась",
  cancelled: "Отменена заказчиком",
  declined: "Отклонена перевозчиком",
};

type Order = typeof carrierOrders.$inferSelect;
const OVERDUE_DAYS = 3;

export function dealStage(o: Order): DealStage {
  if (o.status === "completed") return "completed";
  if (o.status === "cancelled") return "cancelled";
  if (o.status === "declined") return "declined";
  if (o.customerIssueAt) return "issue";
  if ((o.status === "approved" || o.status === "paid") && (o.carrierCompletedAt || tripDayReached(o.tripDate))) return "awaiting_confirmation";
  if (o.status === "paid") return "paid";
  if (o.status === "approved") return o.customerReportedPaidAt ? "payment_reported" : "invoiced";
  return "new";
}

function daysSinceTrip(tripDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tripDate)) return null;
  return Math.floor((Date.parse(`${todayMoscow()}T00:00:00Z`) - Date.parse(`${tripDate}T00:00:00Z`)) / 86_400_000);
}

const average = (r: { cleanliness: number; driving: number; politeness: number; punctuality: number }) =>
  (r.cleanliness + r.driving + r.politeness + r.punctuality) / 4;

/** Everything the owner needs for the deals section: list, KPIs, carrier table and monthly trend. */
export async function ownerDealsReport() {
  const orders = await db.select().from(carrierOrders).orderBy(desc(carrierOrders.updatedAt)).limit(1000);
  const ids = orders.map((o) => o.id);
  const customerIds = [...new Set(orders.map((o) => o.customerUserId).filter((x): x is string => Boolean(x)))];
  const [messages, fileCounts, customers, reviews] = await Promise.all([
    ids.length ? db.select({ orderId: carrierOrderMessages.orderId, senderRole: carrierOrderMessages.senderRole, body: carrierOrderMessages.body, offerAmount: carrierOrderMessages.offerAmount, createdAt: carrierOrderMessages.createdAt })
      .from(carrierOrderMessages).where(inArray(carrierOrderMessages.orderId, ids)).orderBy(carrierOrderMessages.createdAt) : [],
    ids.length ? db.select({ orderId: orderAttachments.orderId, n: sql<number>`count(*)::int` }).from(orderAttachments)
      .where(inArray(orderAttachments.orderId, ids)).groupBy(orderAttachments.orderId) : [],
    customerIds.length ? db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, customerIds)) : [],
    customerIds.length ? db.select({ customerId: carrierReviews.customerId, carrierId: carrierReviews.carrierId, cleanliness: carrierReviews.cleanliness,
      driving: carrierReviews.driving, politeness: carrierReviews.politeness, punctuality: carrierReviews.punctuality, comment: carrierReviews.comment })
      .from(carrierReviews).where(inArray(carrierReviews.customerId, customerIds)) : [],
  ]);
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const filesBy = new Map(fileCounts.map((f) => [f.orderId, f.n]));

  const deals = orders.map((o) => {
    const own = messages.filter((m) => m.orderId === o.id);
    const stage = dealStage(o);
    const since = daysSinceTrip(o.tripDate);
    const issueMsg = [...own].reverse().find((m) => m.body.startsWith("Заказчик сообщил о проблеме с поездкой:"));
    const cancelMsg = [...own].reverse().find((m) => m.senderRole === "system" && /отменил заявку|отклонил заявку/.test(m.body));
    const reason = stage === "issue" || (issueMsg && stage !== "completed")
      ? issueMsg?.body.replace(/^Заказчик сообщил о проблеме с поездкой:\n?/, "").trim() || null
      : stage === "cancelled" || stage === "declined"
        ? cancelMsg?.body.split("\n").slice(1).join(" ").trim() || (stage === "declined" ? "Причина не указана перевозчиком" : "Причина не указана")
        : null;
    // A customer's review belongs to the carrier, so show it only on the deal where the trip was confirmed.
    const review = stage === "completed" && o.customerUserId ? reviews.find((r) => r.customerId === o.customerUserId && r.carrierId === o.carrierId) : undefined;
    const invoiceAt = own.find((m) => m.offerAmount)?.createdAt ?? null;
    const customer = o.customerUserId ? customerById.get(o.customerUserId) : undefined;
    const last = own[own.length - 1];
    return {
      id: o.id,
      stage,
      status: o.status,
      carrierId: o.carrierId,
      carrierName: o.carrierName,
      carrierConnected: Boolean(o.carrierUserId),
      customerName: customer?.name || o.contactName,
      customerEmail: customer?.email || o.email || "",
      phone: o.phone,
      organization: o.organization,
      origin: o.origin,
      destination: o.destination,
      tripDate: o.tripDate,
      tripTime: o.tripTime,
      passengers: o.passengers,
      isChildrenTrip: o.isChildrenTrip,
      // Before an invoice the stored amount is only the carrier's list price.
      amount: invoiceAt ? o.amount : 0,
      listPrice: o.amount,
      invoiceAt: invoiceAt?.toISOString() ?? null,
      reason,
      hadIssue: Boolean(issueMsg),
      overdue: !["completed", "cancelled", "declined"].includes(stage) && since !== null && since >= OVERDUE_DAYS,
      daysSinceTrip: since,
      rating: review ? Math.round(average(review) * 10) / 10 : null,
      reviewComment: review?.comment ?? null,
      messages: own.length,
      files: filesBy.get(o.id) || 0,
      lastMessage: last ? { role: last.senderRole, text: last.body.slice(0, 140), at: last.createdAt.toISOString() } : null,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      paymentReportedAt: o.customerReportedPaidAt?.toISOString() ?? null,
      carrierCompletedAt: o.carrierCompletedAt?.toISOString() ?? null,
      completedAt: o.completedAt?.toISOString() ?? null,
      issueAt: o.customerIssueAt?.toISOString() ?? null,
    };
  });

  const count = (s: DealStage) => deals.filter((d) => d.stage === s).length;
  const closed = deals.filter((d) => ["completed", "cancelled", "declined"].includes(d.stage));
  const completed = deals.filter((d) => d.stage === "completed");
  const moneyDeals = deals.filter((d) => d.stage === "completed" || d.status === "paid");
  const rated = deals.filter((d) => d.stage === "completed" && d.rating !== null);
  const sum = (list: typeof deals) => list.reduce((acc, d) => acc + (d.amount || 0), 0);

  const stats = {
    total: deals.length,
    active: deals.length - closed.length,
    byStage: Object.fromEntries((Object.keys(STAGE_LABEL) as DealStage[]).map((s) => [s, count(s)])) as Record<DealStage, number>,
    completionRate: closed.length ? Math.round((completed.length / closed.length) * 100) : null,
    cancelRate: closed.length ? Math.round(((count("cancelled") + count("declined")) / closed.length) * 100) : null,
    turnover: sum(moneyDeals),
    completedTurnover: sum(completed),
    averageCheck: moneyDeals.length ? Math.round(sum(moneyDeals) / moneyDeals.length) : 0,
    overdue: deals.filter((d) => d.overdue).length,
    issuesTotal: deals.filter((d) => d.hadIssue).length,
    ratedShare: completed.length ? Math.round((rated.length / completed.length) * 100) : null,
    averageRating: rated.length ? Math.round((rated.reduce((a, d) => a + (d.rating || 0), 0) / rated.length) * 10) / 10 : null,
    passengersCarried: completed.reduce((a, d) => a + d.passengers, 0),
  };

  const carrierMap = new Map<number, { carrierId: number; carrierName: string; connected: boolean; deals: number; completed: number; cancelled: number; declined: number; issues: number; turnover: number; ratings: number[] }>();
  for (const d of deals) {
    const row = carrierMap.get(d.carrierId) || { carrierId: d.carrierId, carrierName: d.carrierName, connected: d.carrierConnected, deals: 0, completed: 0, cancelled: 0, declined: 0, issues: 0, turnover: 0, ratings: [] };
    row.deals += 1;
    if (d.stage === "completed") row.completed += 1;
    if (d.stage === "cancelled") row.cancelled += 1;
    if (d.stage === "declined") row.declined += 1;
    if (d.hadIssue) row.issues += 1;
    if (d.stage === "completed" || d.status === "paid") row.turnover += d.amount || 0;
    if (d.stage === "completed" && d.rating !== null) row.ratings.push(d.rating);
    row.connected ||= d.carrierConnected;
    carrierMap.set(d.carrierId, row);
  }
  const carriers = [...carrierMap.values()].map(({ ratings, ...row }) => ({
    ...row,
    completionRate: row.completed + row.cancelled + row.declined ? Math.round((row.completed / (row.completed + row.cancelled + row.declined)) * 100) : null,
    averageRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
  })).sort((a, b) => b.deals - a.deals || b.completed - a.completed);

  const months: { month: string; created: number; completed: number; cancelled: number; turnover: number }[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    months.push({
      month: key,
      created: deals.filter((x) => x.createdAt.startsWith(key)).length,
      completed: deals.filter((x) => x.completedAt?.startsWith(key)).length,
      cancelled: deals.filter((x) => (x.stage === "cancelled" || x.stage === "declined") && x.updatedAt.startsWith(key)).length,
      turnover: deals.filter((x) => x.completedAt?.startsWith(key)).reduce((a, x) => a + x.amount, 0),
    });
  }

  return { deals, stats, carriers, months, generatedAt: new Date().toISOString() };
}

export async function ownerDealDetail(id: number) {
  const [order] = await db.select().from(carrierOrders).where(eq(carrierOrders.id, id)).limit(1);
  return order ?? null;
}

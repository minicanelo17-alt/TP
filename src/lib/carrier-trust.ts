import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrderMessages, carrierOrders, carrierPayments, carrierProfiles, users } from "@/db/schema";
import { PLANS, isPlan, type CarrierTrust, type PlanId } from "@/lib/plans";

type Input = { ownerUserId: string; rating: number; reviews: number };

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Active placement plan of each carrier (highest plan among current periods). */
export async function activePlans(userIds: string[]) {
  const result = new Map<string, PlanId>();
  if (!userIds.length) return result;
  const now = Date.now();
  const rows = await db.select({ userId: carrierPayments.userId, plan: carrierPayments.plan, startsAt: carrierPayments.periodStartsAt, endsAt: carrierPayments.periodEndsAt })
    .from(carrierPayments).where(and(inArray(carrierPayments.userId, userIds), eq(carrierPayments.status, "succeeded")));
  for (const r of rows) {
    const current = (!r.startsAt || r.startsAt.getTime() <= now) && (!r.endsAt || r.endsAt.getTime() > now);
    if (!current || !isPlan(r.plan)) continue;
    const prev = result.get(r.userId);
    if (!prev || PLANS[r.plan].rank > PLANS[prev].rank) result.set(r.userId, r.plan);
  }
  return result;
}

/**
 * Reliability passport of published carriers, inspired by ATI.SU participant passports:
 * verified documents, tenure, confirmed trips, reviews, decline rate, reply speed and open claims.
 */
export async function carrierTrust(inputs: Input[]) {
  const result = new Map<string, CarrierTrust>();
  const ids = [...new Set(inputs.map((i) => i.ownerUserId))];
  if (!ids.length) return result;
  const [profiles, accounts, orders] = await Promise.all([
    db.select({ userId: carrierProfiles.userId, status: carrierProfiles.status }).from(carrierProfiles).where(inArray(carrierProfiles.userId, ids)),
    db.select({ id: users.id, createdAt: users.createdAt }).from(users).where(inArray(users.id, ids)),
    db.select({ id: carrierOrders.id, carrierUserId: carrierOrders.carrierUserId, status: carrierOrders.status, createdAt: carrierOrders.createdAt,
      customerUserId: carrierOrders.customerUserId, completedAt: carrierOrders.completedAt, customerIssueAt: carrierOrders.customerIssueAt }).from(carrierOrders).where(inArray(carrierOrders.carrierUserId, ids)),
  ]);
  const orderIds = orders.map((o) => o.id);
  const replies = orderIds.length
    ? await db.select({ orderId: carrierOrderMessages.orderId, createdAt: carrierOrderMessages.createdAt }).from(carrierOrderMessages)
      .where(and(inArray(carrierOrderMessages.orderId, orderIds), eq(carrierOrderMessages.senderRole, "carrier"))).orderBy(asc(carrierOrderMessages.createdAt))
    : [];
  const firstReply = new Map<number, Date>();
  for (const r of replies) if (!firstReply.has(r.orderId)) firstReply.set(r.orderId, r.createdAt);

  for (const input of inputs) {
    const uid = input.ownerUserId;
    const own = orders.filter((o) => o.carrierUserId === uid);
    const verifiedDocs = profiles.find((p) => p.userId === uid)?.status === "approved";
    const since = accounts.find((a) => a.id === uid)?.createdAt ?? null;
    const completedTrips = own.filter((o) => o.status === "completed").length;
    const decided = own.filter((o) => o.status !== "pending" && o.status !== "cancelled");
    const declineRate = decided.length >= 3 ? Math.round((own.filter((o) => o.status === "declined").length / decided.length) * 100) : null;
    const replyTimes = own.flatMap((o) => { const r = firstReply.get(o.id); return r ? [(r.getTime() - o.createdAt.getTime()) / 60_000] : []; });
    const responseMinutes = replyTimes.length >= 2 ? Math.max(1, Math.round(median(replyTimes)!)) : null;
    const openClaims = own.filter((o) => o.customerIssueAt && o.status !== "completed").length;

    let score = 30;
    if (verifiedDocs) score += 20;
    if (since) score += Math.min(10, Math.floor((Date.now() - since.getTime()) / (30 * 86_400_000)));
    score += Math.min(20, completedTrips);
    if (input.reviews > 0) score += (input.rating / 50) * 15 * Math.min(1, input.reviews / 5);
    if (declineRate !== null) score -= Math.min(20, declineRate * 0.3);
    if (responseMinutes !== null) score += responseMinutes <= 60 ? 5 : responseMinutes <= 240 ? 3 : 0;
    score -= Math.min(30, openClaims * 10);
    const value = Math.max(0, Math.min(100, Math.round(score)));
    const customers = new Map<string,number>();
    for(const o of own) if(o.status==="completed" && o.customerUserId) customers.set(o.customerUserId,(customers.get(o.customerUserId)??0)+1);
    result.set(uid, {
      recentTrips:own.filter(o=>o.status==="completed" && o.completedAt && o.completedAt.getTime()>Date.now()-90*86400000).length,
      repeatClients:[...customers.values()].filter(n=>n>=2).length,
      score: value,
      level: value >= 85 ? "top" : value >= 70 ? "high" : value >= 50 ? "good" : "new",
      verifiedDocs, memberSince: since?.toISOString() ?? null, completedTrips, declineRate, responseMinutes, openClaims,
    });
  }
  return result;
}

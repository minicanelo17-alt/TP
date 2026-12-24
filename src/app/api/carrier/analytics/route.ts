import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { carrierEvents, carrierOrders, carrierReviews, routeSearches } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { todayMoscow } from "@/lib/order-chat";
import { activePlans } from "@/lib/carrier-trust";
import { PLANS } from "@/lib/plans";
import { getShared } from "@/lib/platform-store";
import { normalizeCityKey } from "@/lib/types";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const shiftDay = (day: string, delta: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

type Totals = { impressions: number; views: number; visitors: number; phone: number; whatsapp: number; website: number; bookingStarts: number; favorites: number; orders: number; completed: number };

/** Activity of the signed-in carrier's own catalog card: current period vs the previous one. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "carrier") return json({ error: "Войдите как перевозчик." }, 403);
  const requested = Number(new URL(request.url).searchParams.get("days"));
  const plan = (await activePlans([user.id]).catch(() => new Map())).get(user.id) ?? "base";
  const maxDays = PLANS[plan as keyof typeof PLANS].analyticsDays;
  const wanted = [7, 30, 90].includes(requested) ? requested : 30;
  const days = Math.min(wanted, maxDays);
  try {
    const shared = await getShared();
    const card = shared.carriers.find((c) => c.ownerUserId === user.id);
    if (!card) return json({ published: false, days, plan, maxDays });

    const today = todayMoscow();
    const from = shiftDay(today, -(days - 1));
    const prevFrom = shiftDay(from, -days);
    const fromTs = new Date(`${from}T00:00:00+03:00`);
    const prevTs = new Date(`${prevFrom}T00:00:00+03:00`);

    const [events, visitors, orders, reviews, searches] = await Promise.all([
      db.select({ day: carrierEvents.day, type: carrierEvents.type, n: sql<number>`count(*)::int` }).from(carrierEvents)
        .where(and(eq(carrierEvents.carrierId, card.id), gte(carrierEvents.day, prevFrom))).groupBy(carrierEvents.day, carrierEvents.type),
      db.select({ current: sql<number>`count(distinct ${carrierEvents.visitorHash}) filter (where ${carrierEvents.day} >= ${from})::int`,
        previous: sql<number>`count(distinct ${carrierEvents.visitorHash}) filter (where ${carrierEvents.day} < ${from})::int` })
        .from(carrierEvents).where(and(eq(carrierEvents.carrierId, card.id), gte(carrierEvents.day, prevFrom), inArray(carrierEvents.type, ["view", "phone", "whatsapp", "website", "booking_start", "favorite"]))),
      db.select({ createdAt: carrierOrders.createdAt, completedAt: carrierOrders.completedAt }).from(carrierOrders)
        .where(and(eq(carrierOrders.carrierUserId, user.id), gte(carrierOrders.createdAt, prevTs))),
      db.select({ c: carrierReviews.cleanliness, d: carrierReviews.driving, p: carrierReviews.politeness, t: carrierReviews.punctuality, createdAt: carrierReviews.createdAt })
        .from(carrierReviews).where(eq(carrierReviews.carrierId, card.id)),
      db.select({ origin: routeSearches.originCity, destination: routeSearches.destinationCity }).from(routeSearches)
        .where(and(gte(routeSearches.createdAt, fromTs), lt(routeSearches.createdAt, new Date()))).limit(5000),
    ]);

    const empty = (): Totals => ({ impressions: 0, views: 0, visitors: 0, phone: 0, whatsapp: 0, website: 0, bookingStarts: 0, favorites: 0, orders: 0, completed: 0 });
    const current = empty(); const previous = empty();
    const key: Record<string, keyof Totals> = { impression: "impressions", view: "views", phone: "phone", whatsapp: "whatsapp", website: "website", booking_start: "bookingStarts", favorite: "favorites" };
    const series = new Map<string, { day: string; impressions: number; views: number; contacts: number; orders: number }>();
    for (let i = 0; i < days; i++) { const d = shiftDay(from, i); series.set(d, { day: d, impressions: 0, views: 0, contacts: 0, orders: 0 }); }
    for (const e of events) {
      const target = e.day >= from ? current : previous;
      target[key[e.type]] += e.n;
      const point = series.get(e.day);
      if (point) {
        if (e.type === "impression") point.impressions += e.n;
        else if (e.type === "view") point.views += e.n;
        else if (e.type === "phone" || e.type === "whatsapp" || e.type === "website") point.contacts += e.n;
      }
    }
    current.visitors = visitors[0]?.current ?? 0; previous.visitors = visitors[0]?.previous ?? 0;
    for (const o of orders) {
      const inCurrent = o.createdAt >= fromTs;
      (inCurrent ? current : previous).orders += 1;
      if (inCurrent) { const p = series.get(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(o.createdAt)); if (p) p.orders += 1; }
      if (o.completedAt) (o.completedAt >= fromTs ? current : previous).completed += o.completedAt >= prevTs ? 1 : 0;
    }

    const cities = new Set((Array.isArray(card.cities) ? card.cities : []).map((c) => normalizeCityKey(String(c))).filter(Boolean));
    const demand = new Map<string, number>();
    for (const s of searches) {
      if (!cities.has(normalizeCityKey(s.origin)) && !cities.has(normalizeCityKey(s.destination))) continue;
      const k = `${s.origin} → ${s.destination}`;
      demand.set(k, (demand.get(k) || 0) + 1);
    }
    const ratingOf = (r: { c: number; d: number; p: number; t: number }) => (r.c + r.d + r.p + r.t) / 4;

    return json({
      published: true,
      days,
      plan,
      maxDays,
      carrier: { id: card.id, name: card.name },
      current, previous,
      series: [...series.values()],
      reviews: {
        total: reviews.length,
        inPeriod: reviews.filter((r) => r.createdAt >= fromTs).length,
        average: reviews.length ? Math.round((reviews.reduce((a, r) => a + ratingOf(r), 0) / reviews.length) * 10) / 10 : null,
      },
      busyDates: (Array.isArray(card.unavailableDates) ? card.unavailableDates.map(String) : []).filter((d) => d >= today).length,
      demand: [...demand.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([route, count]) => ({ route, count })),
      generatedAt: new Date().toISOString(),
    });
  } catch {
    return json({ error: "Не удалось загрузить аналитику." }, 500);
  }
}

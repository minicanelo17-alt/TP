import { count, desc, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { carrierPayments, carrierProfiles, carrierReviews, catalogEntries, routeSearches, users, visitorPresence } from "@/db/schema";
import { seedCatalog } from "@/lib/catalog-store";
import { ownerLoggedIn } from "@/lib/owner-auth";
import type { OwnerAnalytics } from "@/lib/owner-analytics-types";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!await ownerLoggedIn()) return Response.json({ error: "Войдите как владелец." }, { status: 401 });
  try {
    const now = Date.now();
    const sevenDays = new Date(now - 7 * 86_400_000);
    const cutoff = new Date(now - 30 * 86_400_000);
    await Promise.all([
      db.delete(visitorPresence).where(lt(visitorPresence.lastSeenAt, cutoff)),
      db.delete(routeSearches).where(lt(routeSearches.createdAt, cutoff)),
      seedCatalog(),
    ]);
    const [people, entries, payments, profiles, reviews, visitors, routes, searchTotals] = await Promise.all([
      db.select({ role: users.role, createdAt: users.createdAt }).from(users),
      db.select({ id: catalogEntries.id, hidden: catalogEntries.hidden, data: catalogEntries.data }).from(catalogEntries),
      db.select({ status: carrierPayments.status, source: carrierPayments.source, amountKopecks: carrierPayments.amountKopecks,
        periodStartsAt: carrierPayments.periodStartsAt, periodEndsAt: carrierPayments.periodEndsAt }).from(carrierPayments),
      db.select({ status: carrierProfiles.status }).from(carrierProfiles),
      db.select({ cleanliness: carrierReviews.cleanliness, driving: carrierReviews.driving,
        politeness: carrierReviews.politeness, punctuality: carrierReviews.punctuality }).from(carrierReviews),
      db.select({ role: visitorPresence.role, currentView: visitorPresence.currentView,
        device: visitorPresence.device, lastSeenAt: visitorPresence.lastSeenAt }).from(visitorPresence),
      db.select({ originCity: routeSearches.originCity, destinationCity: routeSearches.destinationCity,
        count: count() }).from(routeSearches).groupBy(routeSearches.originCity, routeSearches.destinationCity)
        .orderBy(desc(count())).limit(6),
      db.select({ count: count() }).from(routeSearches),
    ]);
    const online = visitors.filter((item) => item.lastSeenAt.getTime() > now - 120_000);
    const active24h = visitors.filter((item) => item.lastSeenAt.getTime() > now - 86_400_000).length;
    const active7d = visitors.filter((item) => item.lastSeenAt.getTime() > sevenDays.getTime()).length;
    const successfulPaid = payments.filter((p) => p.status === "succeeded" && p.source === "paid");
    const avgReview = reviews.length ? Math.round(reviews.reduce((sum, r) =>
      sum + (r.cleanliness + r.driving + r.politeness + r.punctuality) / 4, 0) / reviews.length * 10) / 10 : null;
    const analytics: OwnerAnalytics = {
      generatedAt: new Date(now).toISOString(),
      onlineNow: online.length,
      active24h,
      active7d,
      onlineCustomers: online.filter((v) => v.role === "customer").length,
      onlineCarriers: online.filter((v) => v.role === "carrier").length,
      onlineOwners: online.filter((v) => v.role === "owner").length,
      onlineGuests: online.filter((v) => v.role === "guest").length,
      onlineFeed: online.sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime()).slice(0, 12)
        .map((v) => ({ role: v.role, currentView: v.currentView, device: v.device,
          secondsAgo: Math.max(0, Math.floor((now - v.lastSeenAt.getTime()) / 1000)) })),
      totalAccounts: people.length,
      registeredCustomers: people.filter((p) => p.role === "customer").length,
      registeredCarriers: people.filter((p) => p.role === "carrier").length,
      newAccounts7d: people.filter((p) => p.createdAt >= sevenDays).length,
      visibleCarriers: entries.filter((e) => !e.hidden).length,
      hiddenCarriers: entries.filter((e) => e.hidden).length,
      realCarriersInCatalog: entries.filter((e) => !e.hidden && !e.data.demo).length,
      pendingProfiles: profiles.filter((p) => p.status === "pending_review").length,
      paidSubscriptions: successfulPaid.filter((p) => p.periodStartsAt && (!p.periodEndsAt || p.periodEndsAt.getTime() > now)).length,
      pendingPayments: payments.filter((p) => p.status === "pending" && p.source === "paid").length,
      paidRevenueRub: successfulPaid.reduce((sum, p) => sum + p.amountKopecks, 0) / 100,
      promoClaimed: payments.filter((p) => p.status === "succeeded" && p.source === "promo").length,
      totalReviews: reviews.length,
      averageReview: avgReview,
      totalSearches30d: searchTotals[0]?.count || 0,
      topRoutes: routes.map((r) => ({ route: `${r.originCity} → ${r.destinationCity}`, count: r.count })),
    };
    return Response.json(analytics, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Не удалось загрузить аналитику." }, { status: 500 });
  }
}

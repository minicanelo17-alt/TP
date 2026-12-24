import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierReviews, catalogEntries } from "@/db/schema";
import { activePlans, carrierTrust } from "@/lib/carrier-trust";
import { PLANS } from "@/lib/plans";
import { getShared } from "@/lib/platform-store";
import { normalizeCityKey, type Carrier, type Trip } from "@/lib/types";

/** Гарантирует, что общее состояние создано и каталог синхронизирован (создание делает getShared). */
export async function seedCatalog() {
  await getShared();
}

export async function getCatalog(trip?: Trip): Promise<Carrier[]> {
  await seedCatalog();
  const [entries, reviews] = await Promise.all([
    db.select().from(catalogEntries).where(eq(catalogEntries.hidden, 0)),
    db.select({ carrierId: carrierReviews.carrierId, cleanliness: carrierReviews.cleanliness,
      driving: carrierReviews.driving, politeness: carrierReviews.politeness,
      punctuality: carrierReviews.punctuality }).from(carrierReviews),
  ]);
  const owned = entries.flatMap(({ data }) => {
    const owner = (data as { ownerUserId?: unknown }).ownerUserId;
    if (typeof owner !== "string" || data.demo) return [];
    const rows = reviews.filter((r) => r.carrierId === data.id);
    const rating = rows.length ? Math.round(rows.reduce((sum, r) => sum + (r.cleanliness + r.driving + r.politeness + r.punctuality) / 4, 0) / rows.length * 10) : 0;
    return [{ ownerUserId: owner, rating, reviews: rows.length }];
  });
  const [trustMap, planMap] = await Promise.all([
    carrierTrust(owned).catch(() => new Map()),
    activePlans(owned.map((o) => o.ownerUserId)).catch(() => new Map()),
  ]);
  return entries.map(({ data }) => {
    const owner = typeof (data as { ownerUserId?: unknown }).ownerUserId === "string" ? (data as unknown as { ownerUserId: string }).ownerUserId : null;
    const rows = reviews.filter((r) => r.carrierId === data.id);
    const rating = rows.length ? Math.round(rows.reduce((sum, r) => sum + (r.cleanliness + r.driving + r.politeness + r.punctuality) / 4, 0) / rows.length * 10) : 0;
    return {
      ...data,
      cities: Array.isArray(data.cities) ? data.cities : [],
      busClass: data.busClass ?? (data.kind === "bus" ? (data.seats >= 40 ? "large" : "medium") : null),
      corporateShuttle: data.corporateShuttle ?? (data.demo && [1, 4, 5].includes(data.id)),
      verified: data.demo ? false : data.verified,
      rating,
      reviews: rows.length,
      ...(owner && !data.demo ? { trust: trustMap.get(owner), plan: planMap.get(owner) ?? "base" } : {}),
    };
  }).filter((carrier) => {
    if (!trip) return true;
    const origin = normalizeCityKey(trip.origin);
    const destination = normalizeCityKey(trip.destination);
    const available = new Set(carrier.cities.map((c) => normalizeCityKey(c)).filter(Boolean));
    const matchesCities = origin && destination
      ? (origin === destination ? available.has(origin) : (available.has(origin) && available.has(destination)))
      : origin
        ? available.has(origin)
        : destination
          ? available.has(destination)
          : true;
    return carrier.seats >= trip.passengers && (!trip.withChildren || carrier.childrenAllowed) &&
      matchesCities &&
      !carrier.unavailableDates?.includes(trip.date);
  }).sort(recommendedOrder);
}

/** Recommended order: real carriers first, then plan (Premium → Business → Start), reliability, rating. */
export function recommendedOrder(a: Carrier, b: Carrier) {
  return Number(Boolean(a.demo)) - Number(Boolean(b.demo)) ||
    PLANS[b.plan ?? "base"].rank - PLANS[a.plan ?? "base"].rank ||
    (b.trust?.score ?? 0) - (a.trust?.score ?? 0) ||
    b.rating - a.rating || b.reviews - a.reviews || a.id - b.id;
}

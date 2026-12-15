import { toPublicCarrier, type PublicCarrier } from "@/lib/public-carrier";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierReviews, catalogEntries } from "@/db/schema";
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
  return entries.map(({ data }) => {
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
  }).sort((a, b) => Number(Boolean(a.demo)) - Number(Boolean(b.demo)) || b.rating - a.rating || b.reviews - a.reviews || a.id - b.id);
}
/** Каталог для анонимного посетителя: без контактов и служебных полей. */
export async function getPublicCatalog(): Promise<PublicCarrier[]> {
  const all = await getCatalog();
  return all.map(toPublicCarrier);
}

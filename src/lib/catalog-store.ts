import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierReviews, catalogEntries } from "@/db/schema";
import { searchCatalog as demoCatalog } from "@/lib/mock-server";
import { parseAddressEndpoint, type Carrier, type Trip } from "@/lib/types";

export async function seedCatalog() {
  const examples = demoCatalog().filter((carrier) => carrier.demo);
  if (examples.length) {
    await db.insert(catalogEntries).values(examples.map((carrier) => ({
      id: carrier.id,
      data: { ...carrier, rating: 0, reviews: 0 },
    }))).onConflictDoNothing();
  }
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
      busClass: data.busClass ?? (data.kind === "bus" ? (data.seats >= 40 ? "large" : "medium") : null),
      corporateShuttle: data.corporateShuttle ?? (data.demo && [1, 4, 5].includes(data.id)),
      verified: data.demo ? false : data.verified,
      rating,
      reviews: rows.length,
    };
  }).filter((carrier) => {
    if (!trip) return true;
    const origin = parseAddressEndpoint(trip.origin).city.toLowerCase();
    const destination = parseAddressEndpoint(trip.destination).city.toLowerCase();
    const available = carrier.cities.map((c) => c.toLowerCase());
    return carrier.seats >= trip.passengers && (!trip.withChildren || carrier.childrenAllowed) &&
      available.includes(origin) && available.includes(destination) &&
      !carrier.unavailableDates?.includes(trip.date);
  }).sort((a, b) => b.rating - a.rating || b.reviews - a.reviews || a.id - b.id);
}

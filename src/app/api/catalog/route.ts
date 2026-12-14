import { getCatalog } from "@/lib/catalog-store";
import { db } from "@/db";
import { routeSearches } from "@/db/schema";
import { parseAddressEndpoint, type Trip } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const origin = query.get("origin")?.slice(0, 180) || "";
  const destination = query.get("destination")?.slice(0, 180) || "";
  const date = query.get("date")?.slice(0, 10) || "";
  const hasTripParams = Boolean(origin || destination || date);

  const trip: Trip | undefined = hasTripParams ? {
    origin,
    destination,
    date,
    passengers: Math.min(100, Math.max(1, Number(query.get("passengers")) || 1)),
    withChildren: query.get("withChildren") === "true",
  } : undefined;
  try {
    const carriers = await getCatalog(trip);
    if (trip) {
      const originCity = parseAddressEndpoint(trip.origin).city.slice(0, 100);
      const destinationCity = parseAddressEndpoint(trip.destination).city.slice(0, 100);
      if (originCity && destinationCity && originCity.toLowerCase() !== destinationCity.toLowerCase()) {
        await db.insert(routeSearches).values({ originCity, destinationCity }).catch(() => {});
      }
    }
    return Response.json({ carriers }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Не удалось загрузить каталог." }, { status: 500 });
  }
}

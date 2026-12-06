import { getCatalog } from "@/lib/catalog-store";
import type { Trip } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const origin = query.get("origin")?.slice(0, 180) || "";
  const destination = query.get("destination")?.slice(0, 180) || "";
  const trip: Trip | undefined = origin && destination ? {
    origin,
    destination,
    date: query.get("date")?.slice(0, 10) || "",
    passengers: Math.min(100, Math.max(1, Number(query.get("passengers")) || 1)),
    withChildren: query.get("withChildren") === "true",
  } : undefined;
  try {
    return Response.json({ carriers: await getCatalog(trip) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Не удалось загрузить каталог." }, { status: 500 });
  }
}

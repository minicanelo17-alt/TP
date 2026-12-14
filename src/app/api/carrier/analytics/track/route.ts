import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierActivityEvents, catalogEntries } from "@/db/schema";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const VALID_EVENTS = new Set([
  "impression",
  "card_view",
  "phone_click",
  "chat_start",
  "favorite_add",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const carrierId = Number(body.carrierId);
    const eventType = typeof body.event === "string" ? body.event : "";
    const source = typeof body.source === "string" ? body.source.slice(0, 50) : "catalog";
    const device = typeof body.device === "string" ? body.device.slice(0, 50) : "browser";

    if (!Number.isInteger(carrierId) || carrierId < 1 || !VALID_EVENTS.has(eventType)) {
      return json({ error: "Некорректные параметры события." }, 400);
    }

    // Resolve carrier's ownerUserId if present in catalog_entries
    const [entry] = await db
      .select({ data: catalogEntries.data })
      .from(catalogEntries)
      .where(eq(catalogEntries.id, carrierId))
      .limit(1);

    const rawData = entry?.data as Record<string, unknown> | undefined;
    const carrierUserId =
      typeof rawData?.ownerUserId === "string" && rawData.ownerUserId
        ? rawData.ownerUserId
        : null;

    await db.insert(carrierActivityEvents).values({
      carrierId,
      carrierUserId,
      eventType: eventType as
        | "impression"
        | "card_view"
        | "phone_click"
        | "chat_start"
        | "favorite_add",
      source,
      device,
    });

    return json({ ok: true });
  } catch {
    return json({ error: "Не удалось записать событие." }, 500);
  }
}

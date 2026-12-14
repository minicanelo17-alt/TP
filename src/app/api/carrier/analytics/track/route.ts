import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { carrierActivityEvents, catalogEntries } from "@/db/schema";

let tableEnsured = false;
async function ensureEventsTable() {
  if (tableEnsured) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS carrier_activity_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        carrier_id integer NOT NULL,
        carrier_user_id uuid,
        event_type text NOT NULL,
        source text DEFAULT 'catalog',
        device text DEFAULT 'desktop',
        created_at timestamp with time zone DEFAULT now() NOT NULL
      );
      CREATE INDEX IF NOT EXISTS carrier_activity_carrier_created_idx ON carrier_activity_events (carrier_id, created_at);
      CREATE INDEX IF NOT EXISTS carrier_activity_user_created_idx ON carrier_activity_events (carrier_user_id, created_at);
    `);
    tableEnsured = true;
  } catch {
    // ignore
  }
}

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
  await ensureEventsTable();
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

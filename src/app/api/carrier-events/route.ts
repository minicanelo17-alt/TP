import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { carrierEvents, catalogEntries } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { CARRIER_EVENT_TYPES, type CarrierEventType } from "@/lib/carrier-events-shared";
import { todayMoscow } from "@/lib/order-chat";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const ok = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
const BOT = /bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|facebookexternalhit|curl|wget/i;
const cookieName = "tp_visitor_id";
const salt = () => process.env.ANALYTICS_SALT || process.env.PLATFORM_ADMIN_KEY || process.env.DATABASE_URL || "transport";

/** Anonymous storefront events for carrier analytics. Always answers 204 so tracking never affects the page. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 8000) return ok();
  if (BOT.test(request.headers.get("user-agent") || "")) return ok();
  let events: { carrierId: number; type: CarrierEventType }[] = [];
  try {
    const raw = await request.text();
    if (raw.length > 8000) return ok();
    const body = JSON.parse(raw) as { events?: unknown };
    if (!Array.isArray(body.events)) return ok();
    events = body.events.slice(0, 60).flatMap((e) => {
      const carrierId = Number((e as { carrierId?: unknown })?.carrierId);
      const type = (e as { type?: unknown })?.type;
      return Number.isSafeInteger(carrierId) && carrierId > 0 && typeof type === "string" && (CARRIER_EVENT_TYPES as readonly string[]).includes(type)
        ? [{ carrierId, type: type as CarrierEventType }] : [];
    });
  } catch { return ok(); }
  if (!events.length) return ok();

  try {
    if (await ownerLoggedIn()) return ok();
    const jar = await cookies();
    let id = jar.get(cookieName)?.value || "";
    if (!/^[a-f0-9]{32}$/.test(id)) {
      id = randomBytes(16).toString("hex");
      jar.set(cookieName, id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
    }
    const visitorHash = createHash("sha256").update(`${salt()}:${id}`).digest("hex").slice(0, 32);
    const ids = [...new Set(events.map((e) => e.carrierId))];
    const [cards, me] = await Promise.all([
      db.select({ id: catalogEntries.id, data: catalogEntries.data }).from(catalogEntries)
        .where(and(inArray(catalogEntries.id, ids), eq(catalogEntries.hidden, 0))),
      getCurrentUser().catch(() => null),
    ]);
    // A carrier looking at its own card is not counted.
    const valid = new Set(cards.filter((c) => !me || (c.data as { ownerUserId?: string }).ownerUserId !== me.id).map((c) => c.id));
    const day = todayMoscow();
    const rows = events.filter((e) => valid.has(e.carrierId)).map((e) => ({ carrierId: e.carrierId, type: e.type, visitorHash, day }));
    if (rows.length) await db.insert(carrierEvents).values(rows).onConflictDoNothing();
  } catch {
    console.error("[carrier-events] Could not store card events.");
  }
  return ok();
}

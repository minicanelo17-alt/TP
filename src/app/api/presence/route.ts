import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/db";
import { visitorPresence } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const cookieName = "tp_visitor_id";
const views = new Set(["search", "orders", "favorites", "security", "account", "carrier", "owner", "privacy", "other"]);

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 256) return new Response(null, { status: 413 });
  let view = "other";
  try {
    const raw = await request.text();
    if (raw.length > 256) return new Response(null, { status: 413 });
    const body: unknown = JSON.parse(raw);
    if (body && typeof body === "object" && "view" in body && typeof body.view === "string" && views.has(body.view)) view = body.view;
  } catch { /* Blank or malformed view is counted as other. */ }

  try {
    const jar = await cookies();
    let id = jar.get(cookieName)?.value || "";
    if (!/^[a-f0-9]{32}$/.test(id)) {
      id = randomBytes(16).toString("hex");
      jar.set(cookieName, id, { httpOnly: true, secure: process.env.NODE_ENV === "production",
        sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
    }
    const [account, isOwner] = await Promise.all([getCurrentUser(), ownerLoggedIn()]);
    const role = isOwner ? "owner" : account?.role || "guest";
    const agent = request.headers.get("user-agent") || "";
    const device = `${/Mobile|Android|iPhone/i.test(agent) ? "Мобильный" : "Компьютер"} · ${/Firefox/i.test(agent) ? "Firefox" : /Edg\//i.test(agent) ? "Edge" : /Chrome/i.test(agent) ? "Chrome" : /Safari/i.test(agent) ? "Safari" : "Браузер"}`;
    await db.insert(visitorPresence).values({ id, userId: account?.id || null, role, currentView: view, device })
      .onConflictDoUpdate({ target: visitorPresence.id, set: { userId: account?.id || null,
        role, currentView: view, device, lastSeenAt: new Date() } });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

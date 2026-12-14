import { and, desc, eq, gte, or } from "drizzle-orm";
import { db } from "@/db";
import {
  carrierActivityEvents,
  carrierOrders,
  carrierProfiles,
  carrierReviews,
  catalogEntries,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getShared } from "@/lib/platform-store";

import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

async function ensureEventsTable() {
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
  } catch (e) {
    console.error("[carrier-analytics] ensureEventsTable notice:", e);
  }
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "carrier") {
    return json({ error: "Войдите как перевозчик." }, 403);
  }

  await ensureEventsTable();

  try {
    const [shared, profile] = await Promise.all([
      getShared().catch(() => ({ carriers: [] })),
      db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1).catch(() => []),
    ]);

    let orders: { id: number; status: string; createdAt: Date }[] = [];
    try {
      orders = await db
        .select({
          id: carrierOrders.id,
          status: carrierOrders.status,
          createdAt: carrierOrders.createdAt,
        })
        .from(carrierOrders)
        .where(eq(carrierOrders.carrierUserId, user.id))
        .orderBy(desc(carrierOrders.createdAt));
    } catch (err) {
      console.error("[carrier-analytics] orders query notice:", err);
      orders = [];
    }

    // Find matched carrier card in shared/catalog
    const matchedCard = shared.carriers.find(
      (c) =>
        c.ownerUserId === user.id ||
        (user.inn && c.inn === user.inn) ||
        (profile[0]?.inn && c.inn === profile[0].inn),
    );
    const carrierId = matchedCard?.id ?? null;

    // Events from the last 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const eventsCondition = carrierId
      ? or(
          eq(carrierActivityEvents.carrierUserId, user.id),
          eq(carrierActivityEvents.carrierId, carrierId),
        )
      : eq(carrierActivityEvents.carrierUserId, user.id);

    let rawEvents: typeof carrierActivityEvents.$inferSelect[] = [];
    try {
      rawEvents = await db
        .select()
        .from(carrierActivityEvents)
        .where(and(eventsCondition, gte(carrierActivityEvents.createdAt, thirtyDaysAgo)))
        .orderBy(desc(carrierActivityEvents.createdAt))
        .limit(1000);
    } catch (err) {
      console.error("[carrier-analytics] events query notice:", err);
      rawEvents = [];
    }

    const impressions = rawEvents.filter((e) => e.eventType === "impression").length;
    const cardViews = rawEvents.filter((e) => e.eventType === "card_view").length;
    const phoneClicks = rawEvents.filter((e) => e.eventType === "phone_click").length;
    const chatStarts = rawEvents.filter((e) => e.eventType === "chat_start").length;
    const favoriteAdds = rawEvents.filter((e) => e.eventType === "favorite_add").length;

    const totalOrders = orders.length;
    const completedOrders = orders.filter((o) => o.status === "completed").length;
    const paidOrders = orders.filter((o) => o.status === "paid").length;

    // Conversion: from card views to inquiries / orders
    const conversionPercent =
      cardViews > 0 ? Math.min(100, Math.round(((totalOrders + chatStarts) / cardViews) * 100)) : 0;

    // Daily breakdown for last 14 days
    const days: { date: string; label: string; impressions: number; views: number; contacts: number; orders: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = dateKey(d);
      const label = d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
      const dayEvents = rawEvents.filter((e) => dateKey(e.createdAt) === key);
      const dayOrders = orders.filter((o) => dateKey(o.createdAt) === key).length;
      days.push({
        date: key,
        label,
        impressions: dayEvents.filter((e) => e.eventType === "impression").length,
        views: dayEvents.filter((e) => e.eventType === "card_view").length,
        contacts: dayEvents.filter((e) => e.eventType === "phone_click" || e.eventType === "chat_start").length,
        orders: dayOrders,
      });
    }

    // Recent activity feed
    const eventLabels: Record<string, string> = {
      impression: "Показ карточки в результатах поиска",
      card_view: "Заказчик открыл подробное описание автопарка",
      phone_click: "Клик по номеру телефона диспетчерской",
      chat_start: "Заказчик начал оформление заявки в чат",
      favorite_add: "Карточка добавлена заказчиком в Избранное",
    };

    const recentFeed = rawEvents.slice(0, 15).map((e) => ({
      id: e.id,
      type: e.eventType,
      title: eventLabels[e.eventType] || "Действие с карточкой",
      device: e.device === "mobile" ? "Смартфон" : "Компьютер / планшет",
      createdAt: e.createdAt.toISOString(),
    }));

    return json({
      carrierId,
      carrierName: profile[0]?.companyName || matchedCard?.name || user.companyName || user.name,
      publishedInCatalog: Boolean(matchedCard && matchedCard.status === "active"),
      profileStatus: profile[0]?.status || "draft",
      metrics: {
        impressions,
        cardViews,
        phoneClicks,
        chatStarts,
        favoriteAdds,
        totalOrders,
        completedOrders,
        paidOrders,
        conversionPercent,
      },
      dailyStats: days,
      recentFeed,
    });
  } catch {
    return json({ error: "Не удалось загрузить аналитику перевозчика." }, 500);
  }
}

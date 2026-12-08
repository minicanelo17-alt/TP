import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { carrierProfiles, carrierVehicles, users } from "@/db/schema";
import { ownerLoggedIn } from "@/lib/owner-auth";
import { startFirstPeriodAfterApproval } from "@/lib/carrier-billing";
import { hidePublishedCarrier, publishApprovedCarrier } from "@/lib/carrier-publish";
import { getShared } from "@/lib/platform-store";
import { normalizeCityList } from "@/lib/types";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const [rows, vehicles, shared] = await Promise.all([
      db.select({ profile: carrierProfiles, email: users.email })
        .from(carrierProfiles)
        .innerJoin(users, eq(users.id, carrierProfiles.userId))
        .where(inArray(carrierProfiles.status, ["pending_review", "approved"]))
        .orderBy(desc(carrierProfiles.updatedAt))
        .limit(200),
      db.select().from(carrierVehicles),
      getShared(),
    ]);
    return json({
      applications: rows.map(({ profile, email }) => {
        const publishedCard = shared.carriers.find((c) => c.ownerUserId === profile.userId);
        const publishedCities = Array.isArray(publishedCard?.cities)
          ? publishedCard.cities.map((c) => String(c))
          : [];
        const profileCities = Array.isArray(profile.cities) && profile.cities.length
          ? profile.cities
          : publishedCities;
        return {
          userId: profile.userId,
          status: profile.status,
          companyName: profile.companyName,
          inn: profile.inn,
          ogrn: profile.ogrn,
          licenseNumber: profile.licenseNumber,
          phone: profile.phone,
          description: profile.description,
          cities: profileCities,
          published: Boolean(publishedCard && publishedCard.status === "active"),
          corporateShuttle: profile.corporateShuttle,
          email,
          updatedAt: profile.updatedAt.toISOString(),
          vehicles: vehicles.filter((v) => v.userId === profile.userId).map((v) => ({
            id: v.id, model: v.model, busClass: v.busClass, seats: v.seats, year: v.year,
            pricePerDay: v.pricePerDay, photoUrl: v.photoUrl,
          })),
        };
      }),
    });
  } catch {
    return json({ error: "Не удалось загрузить анкеты." }, 500);
  }
}

export async function POST(request: Request) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch { return json({ error: "Некорректные данные." }, 400); }

  const userId = typeof body.userId === "string" ? body.userId : "";
  const decision = body.decision;
  if (!/^[0-9a-f-]{36}$/i.test(userId) || (decision !== "approve" && decision !== "reject" && decision !== "republish")) {
    return json({ error: "Некорректное решение." }, 400);
  }

  try {
    const [row] = await db.select({ profile: carrierProfiles, email: users.email })
      .from(carrierProfiles)
      .innerJoin(users, eq(users.id, carrierProfiles.userId))
      .where(eq(carrierProfiles.userId, userId))
      .limit(1);
    if (!row) return json({ error: "Анкета не найдена." }, 404);

    if (decision === "republish") {
      if (row.profile.status !== "approved") return json({ error: "Повторно опубликовать можно только одобренную анкету." }, 409);
      const cities = normalizeCityList(body.cities);
      const finalCities = cities.length ? cities : normalizeCityList(row.profile.cities);
      if (!finalCities.length) return json({ error: "Укажите хотя бы один город обслуживания." }, 400);
      const vehicles = await db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, userId));
      if (!vehicles.length) return json({ error: "У компании нет добавленного транспорта." }, 400);
      await publishApprovedCarrier(row.profile, vehicles, row.email, finalCities);
      await db.update(carrierProfiles).set({ cities: finalCities, updatedAt: new Date() }).where(eq(carrierProfiles.userId, userId));
      await startFirstPeriodAfterApproval(userId);
      return json({ ok: true });
    }

    if (row.profile.status !== "pending_review") return json({ error: "Эта анкета уже обработана." }, 409);

    if (decision === "reject") {
      await db.update(carrierProfiles).set({ status: "rejected", updatedAt: new Date() }).where(eq(carrierProfiles.userId, userId));
      await hidePublishedCarrier(userId);
      return json({ ok: true });
    }

    const incomingCities = normalizeCityList(body.cities);
    const cities = incomingCities.length ? incomingCities : normalizeCityList(row.profile.cities);
    if (!cities.length) return json({ error: "Укажите хотя бы один город, который обслуживает компания." }, 400);

    const vehicles = await db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, userId));
    if (!vehicles.length) return json({ error: "У компании нет добавленного транспорта." }, 400);

    await publishApprovedCarrier(row.profile, vehicles, row.email, cities);
    await db.update(carrierProfiles).set({ status: "approved", cities, updatedAt: new Date() }).where(eq(carrierProfiles.userId, userId));
    await startFirstPeriodAfterApproval(userId);
    return json({ ok: true });
  } catch {
    return json({ error: "Не удалось сохранить решение. Попробуйте ещё раз." }, 500);
  }
}

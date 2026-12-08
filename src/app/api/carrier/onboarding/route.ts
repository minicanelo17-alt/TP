import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierProfiles, carrierVehicles } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getPlatformSettings, getPromoAvailability, latestPayment, paidEntitlement, paymentConfigured, reconcileOwnPending } from "@/lib/carrier-billing";
import { publishApprovedCarrier } from "@/lib/carrier-publish";
import { normalizeCityList } from "@/lib/types";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function carrier() {
  const user = await getCurrentUser();
  return user?.role === "carrier" ? user : null;
}

export async function GET() {
  const user = await carrier();
  if (!user) return respond({ error: "Войдите как перевозчик." }, 403);
  try { await reconcileOwnPending(user.id); } catch { /* fallback to locally confirmed status */ }
  const [entitlement, payment, profile, vehicles, settings, promotion] = await Promise.all([
    paidEntitlement(user.id),
    latestPayment(user.id),
    db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1),
    db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, user.id)),
    getPlatformSettings(),
    getPromoAvailability(),
  ]);
  return respond({
    paid: Boolean(entitlement),
    accessType: entitlement?.source || null,
    accessMonths: entitlement?.periodMonths || null,
    paymentStatus: payment?.status || "not_paid",
    periodEndsAt: entitlement?.periodEndsAt?.toISOString() || null,
    configured: paymentConfigured(),
    price: `${new Intl.NumberFormat("ru-RU").format(settings.subscriptionPriceKopecks / 100)} ₽ / месяц`,
    promo: { ...promotion, available: promotion.enabled && promotion.remaining > 0 && payment?.source !== "promo" },
    profile: profile[0] || null,
    vehicles,
  });
}

export async function POST(request: Request) {
  const user = await carrier();
  if (!user) return respond({ error: "Войдите как перевозчик." }, 403);
  if (!await paidEntitlement(user.id)) return respond({ error: "Сначала оплатите подписку. Заполнение анкеты пока недоступно." }, 403);
  if (Number(request.headers.get("content-length") || 0) > 16_000) return respond({ error: "Слишком большой запрос." }, 413);
  let fields: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 16_000) return respond({ error: "Слишком большой запрос." }, 413);
    fields = JSON.parse(raw);
  } catch { return respond({ error: "Некорректные данные." }, 400); }
  if (!fields || typeof fields !== "object") return respond({ error: "Некорректные данные." }, 400);
  const val = (key: string) => typeof fields[key] === "string" ? String(fields[key]).trim() : "";

  try {
    if (fields.action === "profile") {
      const companyName = val("companyName");
      const inn = val("inn");
      const licenseNumber = val("licenseNumber");
      const phone = val("phone");
      const ogrn = val("ogrn");
      const description = val("description");
      const cities = normalizeCityList(fields.cities);
      const corporateShuttle = fields.corporateShuttle === "on" || fields.corporateShuttle === true;
      if (companyName.length < 2 || companyName.length > 150 || !/^(\d{10}|\d{12})$/.test(inn) ||
          licenseNumber.length < 5 || licenseNumber.length > 100 || phone.length < 7 || phone.length > 40 ||
          ogrn.length > 15 || description.length > 2000) {
        return respond({ error: "Проверьте название, ИНН, лицензию и контактный телефон." }, 400);
      }
      if (!cities.length) {
        return respond({ error: "Укажите хотя бы один город, в который вы ездите." }, 400);
      }
      const [existing] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
      const nextStatus = existing?.status === "approved"
        ? "approved"
        : existing?.status === "pending_review"
          ? "pending_review"
          : "draft";
      await db.insert(carrierProfiles).values({
        userId: user.id, companyName, inn, licenseNumber, phone,
        ogrn: ogrn || null, description: description || null, cities, corporateShuttle, status: nextStatus,
      }).onConflictDoUpdate({
        target: carrierProfiles.userId,
        set: {
          companyName, inn, licenseNumber, phone,
          ogrn: ogrn || null, description: description || null, cities, corporateShuttle,
          status: nextStatus, updatedAt: new Date(),
        },
      });
      if (nextStatus === "approved") {
        const vehicles = await db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, user.id));
        if (vehicles.length) {
          await publishApprovedCarrier(
            { userId: user.id, companyName, inn, ogrn: ogrn || null, licenseNumber, phone, description: description || null, corporateShuttle },
            vehicles,
            user.email,
            cities,
          );
        }
      }
      return respond({ ok: true });
    }
    if (fields.action === "vehicle") {
      const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
      if (!profile) return respond({ error: "Сначала заполните анкету компании." }, 400);
      const model = val("model");
      const busClass = val("busClass");
      const seats = Number(fields.seats);
      const year = Number(fields.year);
      const pricePerDay = Number(fields.pricePerDay);
      const photoUrl = val("photoUrl");
      if (model.length < 2 || model.length > 100 || !["medium", "large", "double_decker"].includes(busClass) || !Number.isInteger(seats) || seats < 1 || seats > 100 ||
          !Number.isInteger(year) || year < 1990 || year > new Date().getFullYear() + 1 ||
          !Number.isInteger(pricePerDay) || pricePerDay < 1 || pricePerDay > 10_000_000 ||
          (photoUrl && (photoUrl.length > 1000 || !/^https:\/\//i.test(photoUrl)))) {
        return respond({ error: "Проверьте модель, количество мест, год, цену и HTTPS-ссылку на фото." }, 400);
      }
      const list = await db.select({ id: carrierVehicles.id }).from(carrierVehicles).where(eq(carrierVehicles.userId, user.id));
      if (list.length >= 10) return respond({ error: "Можно разместить не больше 10 машин." }, 400);
      await db.insert(carrierVehicles).values({ userId: user.id, model, busClass: busClass as "medium" | "large" | "double_decker", seats, year, pricePerDay, photoUrl: photoUrl || null });
      if (profile.status === "approved" && profile.cities?.length) {
        const vehicles = await db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, user.id));
        if (vehicles.length) await publishApprovedCarrier(profile, vehicles, user.email, profile.cities);
      }
      return respond({ ok: true });
    }
    if (fields.action === "deleteVehicle") {
      const id = val("id");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return respond({ error: "Неверный транспорт." }, 400);
      await db.delete(carrierVehicles).where(and(eq(carrierVehicles.id, id), eq(carrierVehicles.userId, user.id)));
      const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
      if (profile?.status === "approved" && profile.cities?.length) {
        const vehicles = await db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, user.id));
        if (vehicles.length) await publishApprovedCarrier(profile, vehicles, user.email, profile.cities);
      }
      return respond({ ok: true });
    }
    if (fields.action === "submit") {
      const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
      const [vehicle] = await db.select({ id: carrierVehicles.id }).from(carrierVehicles).where(eq(carrierVehicles.userId, user.id)).limit(1);
      if (!profile || !vehicle) return respond({ error: "Укажите данные компании и добавьте хотя бы одну машину." }, 400);
      if (!Array.isArray(profile.cities) || !profile.cities.length) {
        return respond({ error: "Укажите хотя бы один город обслуживания в данных компании и сохраните анкету." }, 400);
      }
      await db.update(carrierProfiles).set({ status: "pending_review", updatedAt: new Date() }).where(eq(carrierProfiles.userId, user.id));
      return respond({ ok: true });
    }
    return respond({ error: "Неизвестное действие." }, 400);
  } catch {
    return respond({ error: "Не удалось сохранить данные. Попробуйте позже." }, 500);
  }
}

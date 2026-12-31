import {availableTo} from "@/lib/tender-access";
import { and, count, desc, eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { carrierOrders, carrierPayments, carrierProfiles, carrierVehicles, routeTenders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import {
  getPlatformSettings,
  getPromoAvailability,
  latestPayment,
  paidEntitlement,
  paymentConfigured,
  reconcileOwnPending,
} from "@/lib/carrier-billing";
import { publishApprovedCarrier } from "@/lib/carrier-publish";
import { ALL_CHILDREN_EQUIPMENT_KEYS } from "@/lib/children-opgd";
import { AMENITIES, normalizeCityList } from "@/lib/types";
import { hasConsent, hasPublicationConsent, recordConsent } from "@/lib/consent";
import { todayMoscow } from "@/lib/order-chat";
import { activePlans } from "@/lib/carrier-trust";
import { getCatalog } from "@/lib/catalog-store";

export const dynamic = "force-dynamic";
const respond = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const ALLOWED_AMENITIES = new Set(Object.keys(AMENITIES));
const ALLOWED_CHILDREN_EQ = new Set(ALL_CHILDREN_EQUIPMENT_KEYS);
const MAX_BODY = 3_500_000;

async function carrier() {
  const user = await getCurrentUser();
  return user?.role === "carrier" ? user : null;
}

function sanitizePhoto(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed) && trimmed.length <= 1000) return trimmed;
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length <= 750_000) {
    return trimmed;
  }
  return null;
}

function sanitizePhotos(raw: unknown, extraUrl?: string): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: string[] = [];
  for (const item of list) {
    const clean = sanitizePhoto(item);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= 5) break;
  }
  const extra = sanitizePhoto(extraUrl);
  if (extra && !out.includes(extra) && out.length < 5) out.push(extra);
  return out;
}

async function syncIfApproved(userId: string, email: string) {
  const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, userId)).limit(1);
  if (!profile || profile.status !== "approved" || !profile.cities?.length) return;
  const vehicles = await db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, userId));
  if (!vehicles.length) return;
  await publishApprovedCarrier(profile, vehicles, email, profile.cities);
}

export async function GET() {
  const user = await carrier();
  if (!user) return respond({ error: "Войдите как перевозчик." }, 403);
  try { await reconcileOwnPending(user.id); } catch { /* fallback to locally confirmed status */ }
  const [entitlement, payment, paymentsHistory, profile, vehicles, settings, promotion, ordersCount, tendersCount] = await Promise.all([
    paidEntitlement(user.id),
    latestPayment(user.id),
    db.select().from(carrierPayments).where(eq(carrierPayments.userId, user.id)).orderBy(desc(carrierPayments.createdAt)).limit(30),
    db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1),
    db.select().from(carrierVehicles).where(eq(carrierVehicles.userId, user.id)).orderBy(carrierVehicles.createdAt),
    getPlatformSettings(),
    getPromoAvailability(),
    db.select({ count: count() }).from(carrierOrders).where(eq(carrierOrders.carrierUserId, user.id)),
    db.select({ count: count() }).from(routeTenders).where(availableTo(user.id)),
  ]);
  const priceRub = Math.round(settings.subscriptionPriceKopecks / 100);
  const [planMap, catalog] = await Promise.all([activePlans([user.id]).catch(() => new Map()), getCatalog().catch(() => [])]);
  const ownCard = catalog.find((c) => (c as unknown as { ownerUserId?: string }).ownerUserId === user.id);
  return respond({
    plan: planMap.get(user.id) ?? (entitlement ? entitlement.plan : null),
    planPrices: { base: priceRub, business: Math.round(settings.businessPriceKopecks / 100), premium: Math.round(settings.premiumPriceKopecks / 100) },
    trust: ownCard?.trust ?? null,
    paid: Boolean(entitlement),
    accessType: entitlement?.source || null,
    accessMonths: entitlement?.periodMonths || null,
    paymentStatus: payment?.status || "not_paid",
    periodStartsAt: entitlement?.periodStartsAt?.toISOString() || null,
    periodEndsAt: entitlement?.periodEndsAt?.toISOString() || null,
    configured: paymentConfigured(),
    priceRub,
    price: `${new Intl.NumberFormat("ru-RU").format(priceRub)} ₽ / месяц`,
    promo: { ...promotion, available: promotion.enabled && promotion.remaining > 0 && payment?.source !== "promo" },
    profile: profile[0] || null,
    vehicles,
    payments: paymentsHistory.map((p) => ({
      id: p.id,
      status: p.status,
      source: p.source,
      periodMonths: p.periodMonths,
      amountRub: Math.round(p.amountKopecks / 100),
      paidAt: p.paidAt?.toISOString() || null,
      periodStartsAt: p.periodStartsAt?.toISOString() || null,
      periodEndsAt: p.periodEndsAt?.toISOString() || null,
      createdAt: p.createdAt.toISOString(),
    })),
    counts: {
      orders: ordersCount[0]?.count || 0,
      tenders: tendersCount[0]?.count || 0,
    },
  });
}

export async function POST(request: Request) {
  const user = await carrier();
  if (!user) return respond({ error: "Войдите как перевозчик." }, 403);
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) {
    return respond({ error: "Слишком большой запрос. Уменьшите количество или размер фотографий." }, 413);
  }
  let fields: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return respond({ error: "Слишком большой запрос." }, 413);
    fields = JSON.parse(raw);
  } catch { return respond({ error: "Некорректные данные." }, 400); }
  if (!fields || typeof fields !== "object") return respond({ error: "Некорректные данные." }, 400);
  const val = (key: string) => (typeof fields[key] === "string" ? String(fields[key]).trim() : "");

  try {
    if (fields.action === "profile") {
      const companyName = val("companyName");
      const inn = val("inn");
      const licenseNumber = val("licenseNumber");
      const phone = val("phone");
      const ogrn = val("ogrn");
      const contactName = val("contactName") || user.name;
      const contactEmail = val("contactEmail") || user.email;
      const website = val("website");
      const experienceYears = Math.min(80, Math.max(0, Number(fields.experienceYears ?? 1) || 0));
      const paymentTerms = val("paymentTerms") || "Безналичный расчёт (с НДС / без НДС), СБП, ЭДО";
      const directPaymentUrl = val("directPaymentUrl");
      const paymentRequisites = val("paymentRequisites");
      const description = val("description");
      const cities = normalizeCityList(fields.cities);
      const amenities = Array.isArray(fields.amenities)
        ? [...new Set(fields.amenities.map((a) => String(a)).filter((a) => ALLOWED_AMENITIES.has(a)))]
        : [];
      const childrenAllowed = fields.childrenAllowed === "on" || fields.childrenAllowed === true;
      const gaiNotificationSupport = childrenAllowed && (fields.gaiNotificationSupport === "on" || fields.gaiNotificationSupport === true);
      const childrenEquipment = childrenAllowed && Array.isArray(fields.childrenEquipment)
        ? [...new Set(fields.childrenEquipment.map((k) => String(k)).filter((k) => ALLOWED_CHILDREN_EQ.has(k)))]
        : [];
      const corporateShuttle = fields.corporateShuttle === "on" || fields.corporateShuttle === true;

      if (companyName.length < 2 || companyName.length > 150) {
        return respond({ error: "Укажите название компании или ИП (от 2 символов)." }, 400);
      }
      if (!/^(\d{10}|\d{12})$/.test(inn)) {
        return respond({ error: "ИНН должен содержать 10 цифр (ООО) или 12 цифр (ИП)." }, 400);
      }
      if (licenseNumber.length < 5 || licenseNumber.length > 100) {
        return respond({ error: "Укажите номер лицензии Минтранса / Ространснадзора." }, 400);
      }
      if (phone.length < 7 || phone.length > 40) {
        return respond({ error: "Укажите корректный телефон диспетчерской." }, 400);
      }
      if (ogrn.length > 15 || description.length > 2500 || paymentTerms.length > 240 || paymentRequisites.length > 500 || website.length > 200) {
        return respond({ error: "Проверьте длину текстовых полей анкеты." }, 400);
      }
      if (directPaymentUrl && (directPaymentUrl.length > 500 || !/^https:\/\//i.test(directPaymentUrl))) {
        return respond({ error: "Ссылка банка / СБП на оплату должна начинаться с https://" }, 400);
      }
      if (!cities.length) {
        return respond({ error: "Укажите хотя бы один город, в который вы ездите." }, 400);
      }

      const [existing] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
      if (!existing && (!hasConsent(fields) || !hasPublicationConsent(fields))) {
        return respond({ error: "Отметьте согласие на обработку персональных данных, с Политикой конфиденциальности и на размещение сведений о компании." }, 400);
      }
      const nextStatus = existing?.status === "approved"
        ? "approved"
        : existing?.status === "pending_review"
          ? "pending_review"
          : "draft";

      await db.insert(carrierProfiles).values({
        userId: user.id,
        companyName,
        inn,
        licenseNumber,
        phone,
        ogrn: ogrn || null,
        contactName: contactName.slice(0, 120),
        contactEmail: contactEmail.slice(0, 254),
        website: website || null,
        experienceYears,
        paymentTerms,
        directPaymentUrl: directPaymentUrl || null,
        paymentRequisites: paymentRequisites || null,
        description: description || null,
        cities,
        amenities,
        childrenAllowed,
        gaiNotificationSupport,
        childrenEquipment,
        corporateShuttle,
        status: nextStatus,
      }).onConflictDoUpdate({
        target: carrierProfiles.userId,
        set: {
          companyName,
          inn,
          licenseNumber,
          phone,
          ogrn: ogrn || null,
          contactName: contactName.slice(0, 120),
          contactEmail: contactEmail.slice(0, 254),
          website: website || null,
          experienceYears,
          paymentTerms,
          directPaymentUrl: directPaymentUrl || null,
          paymentRequisites: paymentRequisites || null,
          description: description || null,
          cities,
          amenities,
          childrenAllowed,
          gaiNotificationSupport,
          childrenEquipment,
          corporateShuttle,
          status: nextStatus,
          updatedAt: new Date(),
        },
      });

      // Если вместе с первой анкетой передан начальный транспорт (или массив машин), сохраняем его сразу.
      const initialVehicles = Array.isArray(fields.initialVehicles) ? fields.initialVehicles : [];
      if (initialVehicles.length) {
        const existingVehicles = await db.select({ id: carrierVehicles.id }).from(carrierVehicles).where(eq(carrierVehicles.userId, user.id));
        const slotsLeft = Math.max(0, 20 - existingVehicles.length);
        for (const item of initialVehicles.slice(0, slotsLeft)) {
          if (!item || typeof item !== "object") continue;
          const v = item as Record<string, unknown>;
          const model = typeof v.model === "string" ? v.model.trim() : "";
          const kind = typeof v.kind === "string" && ["bus", "minibus", "van"].includes(v.kind) ? v.kind : "bus";
          const busClass = typeof v.busClass === "string" && ["medium", "large", "double_decker"].includes(v.busClass) ? v.busClass : "medium";
          const seats = Number(v.seats);
          const year = Number(v.year);
          const pricePerDay = Number(v.pricePerDay);
          const photos = sanitizePhotos(v.photos, typeof v.photoUrl === "string" ? v.photoUrl : undefined);
          if (
            model.length >= 2 && model.length <= 100 &&
            Number.isInteger(seats) && seats >= 1 && seats <= 100 &&
            Number.isInteger(year) && year >= 1990 && year <= new Date().getFullYear() + 1 &&
            Number.isInteger(pricePerDay) && pricePerDay >= 100 && pricePerDay <= 10_000_000
          ) {
            await db.insert(carrierVehicles).values({
              userId: user.id,
              kind: kind as "bus" | "minibus" | "van",
              model,
              busClass: busClass as "medium" | "large" | "double_decker",
              seats,
              year,
              pricePerDay,
              photoUrl: photos[0] || null,
              photos,
            });
          }
        }
      }

      if (!existing) await recordConsent(request, "carrier_profile", { userId: user.id, email: user.email }, ["company_publication"]);
      await syncIfApproved(user.id, user.email);
      return respond({ ok: true });
    }

    if (fields.action === "vehicle" || fields.action === "updateVehicle") {
      const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
      if (!profile) return respond({ error: "Сначала заполните анкету компании." }, 400);
      const model = val("model");
      const kind = ["bus", "minibus", "van"].includes(val("kind")) ? val("kind") : "bus";
      const busClass = ["medium", "large", "double_decker"].includes(val("busClass")) ? val("busClass") : "medium";
      const seats = Number(fields.seats);
      const year = Number(fields.year);
      const pricePerDay = Number(fields.pricePerDay);
      const photos = sanitizePhotos(fields.photos, val("photoUrl"));
      if (
        model.length < 2 || model.length > 100 ||
        !Number.isInteger(seats) || seats < 1 || seats > 100 ||
        !Number.isInteger(year) || year < 1990 || year > new Date().getFullYear() + 1 ||
        !Number.isInteger(pricePerDay) || pricePerDay < 100 || pricePerDay > 10_000_000
      ) {
        return respond({ error: "Проверьте модель, количество мест, год выпуска и стоимость заказа." }, 400);
      }
      if (fields.action === "updateVehicle") {
        const id = val("id");
        if (!/^[0-9a-f-]{36}$/i.test(id)) return respond({ error: "Неверный идентификатор транспорта." }, 400);
        await db.update(carrierVehicles)
          .set({
            kind: kind as "bus" | "minibus" | "van",
            model,
            busClass: busClass as "medium" | "large" | "double_decker",
            seats,
            year,
            pricePerDay,
            photoUrl: photos[0] || null,
            photos,
          })
          .where(and(eq(carrierVehicles.id, id), eq(carrierVehicles.userId, user.id)));
      } else {
        const list = await db.select({ id: carrierVehicles.id }).from(carrierVehicles).where(eq(carrierVehicles.userId, user.id));
        if (list.length >= 20) return respond({ error: "Можно разместить не больше 20 единиц транспорта." }, 400);
        await db.insert(carrierVehicles).values({
          userId: user.id,
          kind: kind as "bus" | "minibus" | "van",
          model,
          busClass: busClass as "medium" | "large" | "double_decker",
          seats,
          year,
          pricePerDay,
          photoUrl: photos[0] || null,
          photos,
        });
      }
      await syncIfApproved(user.id, user.email);
      return respond({ ok: true });
    }

    if (fields.action === "deleteVehicle") {
      const id = val("id");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return respond({ error: "Неверный транспорт." }, 400);
      const active = await pool.query("SELECT 1 FROM fleet_runs WHERE carrier=$1 AND vehicle=$2 AND ended IS NULL AND expires>now()", [user.id,id]);
      if (active.rowCount) return respond({error:"Сначала завершите показ рейса в разделе ГЛОНАСС."},409);
      await db.delete(carrierVehicles).where(and(eq(carrierVehicles.id, id), eq(carrierVehicles.userId, user.id)));
      await syncIfApproved(user.id, user.email);
      return respond({ ok: true });
    }

    if (fields.action === "notifyTenders") {
      await db.update(carrierProfiles).set({ notifyTenders: fields.enabled === true, updatedAt: new Date() }).where(eq(carrierProfiles.userId, user.id));
      return respond({ ok: true, enabled: fields.enabled === true });
    }

    if (fields.action === "unavailableDates") {
      const dates = Array.isArray(fields.dates)
        // Past dates are dropped: they no longer affect search and only eat into the limit.
        ? [...new Set(fields.dates.map((d) => String(d).trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= todayMoscow()))].sort().slice(0, 366)
        : [];
      await db.update(carrierProfiles)
        .set({ unavailableDates: dates, updatedAt: new Date() })
        .where(eq(carrierProfiles.userId, user.id));
      await syncIfApproved(user.id, user.email);
      return respond({ ok: true, dates });
    }

    if (fields.action === "submit") {
      if (!await paidEntitlement(user.id)) {
        return respond({ error: "Для отправки на проверку активируйте бесплатный период или оплатите подписку во вкладке «Подписка и счета»." }, 403);
      }
      const [profile] = await db.select().from(carrierProfiles).where(eq(carrierProfiles.userId, user.id)).limit(1);
      const [vehicle] = await db.select({ id: carrierVehicles.id }).from(carrierVehicles).where(eq(carrierVehicles.userId, user.id)).limit(1);
      if (!profile || !vehicle) {
        return respond({ error: "Заполните анкету компании и добавьте хотя бы один транспорт." }, 400);
      }
      if (!Array.isArray(profile.cities) || !profile.cities.length) {
        return respond({ error: "Укажите хотя бы один город выезда в анкете компании." }, 400);
      }
      await db.update(carrierProfiles).set({ status: "pending_review", updatedAt: new Date() }).where(eq(carrierProfiles.userId, user.id));
      return respond({ ok: true });
    }

    return respond({ error: "Неизвестное действие." }, 400);
  } catch {
    return respond({ error: "Не удалось сохранить данные. Попробуйте позже." }, 500);
  }
}

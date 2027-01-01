import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { ownerLoggedIn } from "@/lib/owner-auth";
import { myWatches, demand } from "@/lib/route-radar";
import { normalizeCityKey, parseAddressEndpoint } from "@/lib/types";
import { hasPublicationConsent, recordConsent } from "@/lib/consent";
import { resetMailConfigured } from "@/lib/reset-mail";
const json = (data: object, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => json({ error }, status);
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  if (params.has("owner"))
    return (await ownerLoggedIn())
      ? json({ routes: await demand(null, "") })
      : fail("Нет доступа", 403);
  const u = await getCurrentUser();
  if (!u) return fail("Войдите в кабинет", 403);
  if (u.role === "customer")
    return json({
      watches: await myWatches(u.id),
      mail: resetMailConfigured(),
    });
  if (u.role !== "carrier") return fail("Нет доступа", 403);
  const routes = await demand(u.id, params.get("vehicle") || "");
  return routes
    ? json({ routes })
    : fail(
        "Спрос доступен после одобрения анкеты и добавления транспорта.",
        403,
      );
}

export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (
    u?.role !== "customer" ||
    req.headers.get("sec-fetch-site") === "cross-site" ||
    !req.headers.get("content-type")?.includes("application/json")
  )
    return fail("Войдите как заказчик", 403);
  const raw = await req.text();
  if (raw.length > 4096) return fail("Слишком длинный запрос");
  const b = await Promise.resolve()
    .then(() => JSON.parse(raw))
    .catch(() => null);
  if (b?.action === "remove" && Number.isInteger(b.id)) {
    const r = await pool.query(
      "DELETE FROM route_watches WHERE id=$1 AND customer=$2",
      [b.id, u.id],
    );
    return r.rowCount ? json({ ok: true }) : fail("Поиск не найден", 404);
  }
  if (b?.action !== "watch" || !hasPublicationConsent(b))
    return fail("Подтвердите показ обезличенного спроса");
  const city = (s: unknown) =>
    typeof s === "string" && /^[\p{L} .'-]{2,75}$/u.test(s.trim())
      ? parseAddressEndpoint(s).city.trim()
      : "";
  const origin = city(b.origin),
    destination = city(b.destination),
    from = normalizeCityKey(origin),
    to = normalizeCityKey(destination);
  if (
    !from ||
    !to ||
    from === to ||
    !/[а-яa-z]{2}/i.test(from) ||
    !/[а-яa-z]{2}/i.test(to)
  )
    return fail("Укажите два разных города без адреса");
  const date = b.date,
    clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    typeof b.start !== "string" ||
    typeof b.end !== "string" ||
    !clock.test(b.start) ||
    !clock.test(b.end) ||
    b.end < b.start
  )
    return fail("Проверьте дату и время в пределах одного дня");
  const lo = new Date(date + "T" + b.start + ":00+03:00"),
    hi = new Date(date + "T" + b.end + ":00+03:00");
  if (
    !(hi.getTime() > Date.now()) ||
    hi.getTime() > Date.now() + 366 * 86400000 ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    return fail("Выберите выезд в течение ближайшего года");
  const n = Number(b.passengers),
    budget = b.budget == null || b.budget === "" ? null : Number(b.budget);
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 200 ||
    (budget !== null &&
      (!Number.isInteger(budget) || budget < 100 || budget > 50000000))
  )
    return fail("Проверьте число пассажиров и бюджет");
  const alert = b.alert === true;
  if (alert && !resetMailConfigured()) return fail("Отправка почты недоступна");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [u.id]);
    await c.query(
      "DELETE FROM route_watches WHERE customer=$1 AND latest<=now()",
      [u.id],
    );
    const result = await c.query(
      "INSERT INTO route_watches(customer,origin,destination,from_key,to_key,trip_day,earliest,latest,passengers,children,budget,alert,drop_alert) SELECT $1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13 WHERE (SELECT count(*) FROM route_watches WHERE customer=$1)<12 ON CONFLICT DO NOTHING RETURNING id",
      [
        u.id,
        origin,
        destination,
        from,
        to,
        date,
        lo,
        hi,
        n,
        b.children === true,
        budget,
        alert,
        alert && b.drop === true,
      ],
    );
    await c.query("COMMIT");
    if (!result.rowCount)
      return fail(
        "Можно сохранить 12 поисков и один на направление в день. Удалите прежний поиск, чтобы изменить условия.",
        409,
      );
  } catch {
    await c.query("ROLLBACK");
    return fail("Не удалось сохранить поиск", 500);
  } finally {
    c.release();
  }
  await recordConsent(
    req,
    "tender",
    { userId: u.id, email: u.email },
    alert
      ? [
          "anonymous_route_demand",
          b.drop === true ? "route_price_drop_once" : "route_email_once",
        ]
      : ["anonymous_route_demand"],
  );
  return json({ ok: true }, 201);
}

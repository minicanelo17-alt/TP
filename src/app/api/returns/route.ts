import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { normalizeCityKey } from "@/lib/types";
import {
  hasConsent,
  hasPublicationConsent,
  recordConsent,
} from "@/lib/consent";
import { notify, carrierDealsLink } from "@/lib/order-chat";
import { after } from "next/server";

const json = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => json({ error }, status);
import {
  publicCompanies,
  fields,
  tables,
  available,
} from "@/lib/return-catalog";
import { alertWatchers } from "@/lib/route-radar";
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  if (params.has("mine")) {
    const u = await getCurrentUser();
    if (u?.role !== "carrier") return fail("Только для перевозчиков", 403);
    const rows = (
      await pool.query(
        `SELECT ${fields},r.closed,r.booking,coalesce((${available}) AND p.card IS NOT NULL,false) AS visible ${tables} LEFT JOIN (${publicCompanies}) p ON p.user_id=r.carrier WHERE r.carrier=$1 AND r.departure>now() ORDER BY r.departure`,
        [u.id],
      )
    ).rows;
    return json({ rows });
  }
  const rows = (
    await pool.query(
      `SELECT ${fields} ${tables} JOIN (${publicCompanies}) p ON p.user_id=r.carrier WHERE ${available} ORDER BY r.departure`,
    )
  ).rows;
  const from = normalizeCityKey(params.get("from") || ""),
    to = normalizeCityKey(params.get("to") || "");
  return json({
    rows: rows.filter(
      (r) =>
        (!from || normalizeCityKey(r.origin) === from) &&
        (!to || normalizeCityKey(r.destination) === to),
    ),
  });
}
export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (
    !u ||
    req.headers.get("sec-fetch-site") === "cross-site" ||
    !req.headers.get("content-type")?.includes("application/json")
  )
    return fail("Войдите в кабинет", 403);
  const raw = await req.text();
  if (raw.length > 8000) return fail("Слишком длинный запрос");
  const b = await Promise.resolve()
    .then(() => JSON.parse(raw))
    .catch(() => null);
  if (!b) return fail("Проверьте данные");
  const str = (k: string) => (typeof b[k] === "string" ? b[k].trim() : "");
  if (b.action === "reduce" && u.role === "carrier") {
    if (!Number.isInteger(b.price) || b.price < 100 || !Number.isInteger(b.id))
      return fail("Проверьте цену");
    const q = await pool.query(
      "UPDATE return_trips SET previous_price=price,price=$3,reduced_at=now() WHERE id=$1 AND carrier=$2 AND price>$3 AND booking IS NULL AND NOT closed AND departure>now()",
      [b.id, u.id, b.price],
    );
    if (!q.rowCount) return fail("Проверьте цену и доступность рейса", 409);
    after(async () => {
      await alertWatchers(b.id, true);
    });
    return json({ ok: true });
  }
  const notes = str("notes");
  if (notes.length > 500) return fail("До 500 символов");
  if (u.role === "carrier" && b.action === "post") {
    const origin = str("origin"),
      destination = str("destination"),
      departure = str("departure"),
      price = Number(b.price);
    if (
      !origin ||
      !destination ||
      origin.length > 90 ||
      destination.length > 90 ||
      normalizeCityKey(origin) === normalizeCityKey(destination) ||
      !Number.isInteger(price) ||
      price < 100 ||
      price > 50000000 ||
      !hasPublicationConsent(b)
    )
      return fail("Проверьте разные города, цену и согласие на публикацию");
    if (
      !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(departure) ||
      !(Date.parse(departure + ":00+03:00") > Date.now()) ||
      new Date(departure.slice(0, 10)).toISOString().slice(0, 10) !==
        departure.slice(0, 10)
    )
      return fail("Укажите будущую дату и время по Москве");
    const result = await pool.query(
      `INSERT INTO return_trips(carrier,vehicle,origin,destination,departure,price,notes)
 SELECT $1,v.id,$3,$4,$5::timestamptz,$6,$7 FROM carrier_vehicles v JOIN (${publicCompanies}) p ON p.user_id=v.user_id
 WHERE v.user_id=$1 AND v.id::text=$2 AND NOT (p.unavailable_dates ? $8)
 AND NOT EXISTS(SELECT 1 FROM fleet_runs f WHERE f.vehicle=v.id AND f.ended IS NULL AND f.started<=$5 AND f.expires>$5)
 ON CONFLICT DO NOTHING RETURNING id`,
      [
        u.id,
        str("vehicle"),
        origin,
        destination,
        departure + ":00+03:00",
        price,
        notes,
        departure.slice(0, 10),
      ],
    );
    if (!result.rowCount)
      return fail(
        "Проверьте публикацию компании, доступность машины и отсутствие дубля на это время.",
        409,
      );
    await recordConsent(req, "tender", { userId: u.id, email: u.email }, [
      "return_trip_publication",
    ]);
    after(async () => {
      try {
        await alertWatchers(result.rows[0].id);
      } catch {
        console.error("[radar] Notification failed");
      }
    });
    return json(result.rows[0], 201);
  }
  if (!Number.isInteger(b.id)) return fail("Выберите рейс");
  if (u.role === "carrier" && b.action === "close") {
    const r = await pool.query(
      "UPDATE return_trips SET closed=true WHERE id=$1 AND carrier=$2 AND NOT closed RETURNING id",
      [b.id, u.id],
    );
    return r.rowCount
      ? json({ ok: true })
      : fail("Предложение недоступно", 409);
  }
  if (u.role !== "customer" || b.action !== "request")
    return fail("Только для заказчиков", 403);
  const n = Number(b.passengers);
  if (
    !hasConsent(b) ||
    !hasPublicationConsent(b) ||
    !str("name") ||
    !str("phone") ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 200
  )
    return fail("Укажите контакты, число пассажиров и согласия");
  const c = await pool.connect();
  let email = "",
    order = 0;
  try {
    await c.query("BEGIN");
    const r = (
      await c.query(
        `SELECT ${fields},r.carrier,p.card,u.email,to_char(r.departure AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD') AS day,to_char(r.departure AT TIME ZONE 'Europe/Moscow','HH24:MI') AS hour ${tables} JOIN (${publicCompanies}) p ON p.user_id=r.carrier JOIN users u ON u.id=r.carrier WHERE r.id=$1 AND ${available} FOR UPDATE OF r`,
        [b.id],
      )
    ).rows[0];
    if (
      !r ||
      n > r.seats ||
      r.price !== b.price ||
      (b.children && !r.children_allowed)
    ) {
      await c.query("ROLLBACK");
      return fail("Рейс занят или условия изменились. Обновите список.", 409);
    }
    const summary =
      "Обратный рейс №" +
      r.id +
      " · " +
      r.model +
      " · " +
      r.price +
      " ₽ за автобус\n" +
      r.notes +
      "\n" +
      notes;
    order = (
      await c.query(
        `INSERT INTO carrier_orders(carrier_user_id,carrier_id,carrier_name,customer_user_id,origin,destination,trip_date,trip_time,passengers,contact_name,phone,email,notes,is_children_trip,amount)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        [
          r.carrier,
          r.card,
          r.company_name,
          u.id,
          r.origin,
          r.destination,
          r.day,
          r.hour,
          n,
          str("name").slice(0, 120),
          str("phone").slice(0, 40),
          u.email,
          summary,
          !!b.children,
          r.price,
        ],
      )
    ).rows[0].id;
    await c.query(
      "INSERT INTO carrier_order_messages(order_id,sender_role,sender_name,body) VALUES ($1,'customer',$2,$3)",
      [order, str("name").slice(0, 120), summary],
    );
    await c.query("UPDATE return_trips SET booking=$2 WHERE id=$1", [
      b.id,
      order,
    ]);
    if (b.watch !== undefined) {
      const removed = await c.query(
        "DELETE FROM route_watches WHERE id=$1 AND customer=$2 AND from_key=$3 AND to_key=$4 AND $5::timestamptz BETWEEN earliest AND latest AND passengers=$6 AND children=$7 AND (budget IS NULL OR budget>=$8)",
        [
          b.watch,
          u.id,
          normalizeCityKey(r.origin),
          normalizeCityKey(r.destination),
          r.departure,
          n,
          !!b.children,
          r.price,
        ],
      );
      if (!removed.rowCount) {
        await c.query("ROLLBACK");
        return fail(
          "Поиск остановлен или условия изменились. Обновите радар.",
          409,
        );
      }
    }
    email = r.email;
    await c.query("COMMIT");
  } catch {
    await c.query("ROLLBACK");
    return fail("Не удалось оформить заявку", 409);
  } finally {
    c.release();
  }
  await recordConsent(req, "booking", { userId: u.id, email: u.email }, [
    "contacts_to_carrier",
  ]);
  after(async () => {
    await notify(email, "TransPort · Заявка на обратный рейс", [
      "Новая заявка №" + order,
      carrierDealsLink(),
    ]);
  });
  return json({ order }, 201);
}

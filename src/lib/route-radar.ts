import { pool } from "@/db";
import { normalizeCityKey } from "@/lib/types";
import {
  publicCompanies,
  fields,
  tables,
  available,
} from "@/lib/return-catalog";
import { sendAccountMail, resetMailConfigured } from "@/lib/reset-mail";
import { customerDealsLink } from "@/lib/order-chat";

type Ride = {
  id: number;
  origin: string;
  destination: string;
  departure: Date;
  seats: number;
  price: number;
  children_allowed: boolean;
};
type Watch = {
  id: number;
  from_key: string;
  to_key: string;
  earliest: Date;
  latest: Date;
  budget: number | null;
  children: boolean;
  passengers: number;
};
const activeTrips = `SELECT ${fields} ${tables} JOIN (${publicCompanies}) p ON p.user_id=r.carrier WHERE ${available}`;
function matches(w: Watch, r: Ride) {
  return (
    w.earliest <= r.departure &&
    w.latest >= r.departure &&
    w.passengers <= r.seats &&
    (!w.children || r.children_allowed) &&
    (!w.budget || r.price <= w.budget) &&
    normalizeCityKey(r.origin) === w.from_key &&
    normalizeCityKey(r.destination) === w.to_key
  );
}
export async function myWatches(customer: string) {
  const rows = (
    await pool.query<Watch>(
      "SELECT id,origin,destination,from_key,to_key,earliest,latest,budget,children,passengers,drop_alert,alert,notified_at FROM route_watches WHERE customer=$1 AND latest>now() ORDER BY earliest",
      [customer],
    )
  ).rows;
  if (!rows.length) return [];
  const rides = (
    await pool.query<Ride>(
      activeTrips +
        " AND r.departure BETWEEN $1 AND $2 ORDER BY r.price,r.departure",
      [
        rows[0].earliest,
        new Date(Math.max(...rows.map((w) => w.latest.getTime()))),
      ],
    )
  ).rows;
  return rows.map((w) => ({ ...w, rides: rides.filter((r) => matches(w, r)) }));
}
export async function alertWatchers(id: number, reduction = false) {
  if (!resetMailConfigured()) return;
  const r = (await pool.query<Ride>(activeTrips + " AND r.id=$1", [id]))
    .rows[0];
  if (!r) return;
  const list = (
    await pool.query<Watch>(
      "SELECT * FROM route_watches WHERE from_key=$1 AND to_key=$2 AND $3::timestamptz BETWEEN earliest AND latest AND alert AND drop_alert=$4 AND notified_at IS NULL",
      [
        normalizeCityKey(r.origin),
        normalizeCityKey(r.destination),
        r.departure,
        reduction,
      ],
    )
  ).rows;
  for (const w of list.filter((w) => matches(w, r))) {
    const claim = await pool.query(
      "UPDATE route_watches w SET notified_at=now() FROM users u WHERE w.customer=u.id AND w.id=$1 AND w.alert AND w.notified_at IS NULL AND w.latest>now() AND EXISTS(SELECT 1 FROM return_trips WHERE id=$2 AND booking IS NULL AND NOT closed AND departure>now()) RETURNING u.email",
      [w.id, id],
    );
    if (!claim.rowCount) continue;
    try {
      await sendAccountMail(
        claim.rows[0].email,
        reduction
          ? "TransPort · Цена обратного рейса снижена"
          : "TransPort · Найден обратный рейс",
        [
          reduction
            ? "Снизилась цена рейса по вашему поиску."
            : "Появилось предложение по вашему поиску.",
          w.from_key + " → " + w.to_key,
          r.departure.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" }) +
            " МСК · " +
            r.price +
            " ₽ за автобус",
          "Проверьте доступность в разделе «Радар рейсов». Бронирование не выполнено.",
          customerDealsLink().replace("#messages","#offers"),
          "Это однократное уведомление.",
        ].join("\n\n"),
      );
    } catch {
      await pool.query(
        "UPDATE route_watches SET notified_at=NULL WHERE id=$1",
        [w.id],
      );
    }
  }
}
type WindowRow = {
  origin: string;
  destination: string;
  from_key: string;
  to_key: string;
  day: string;
  lo: number;
  hi: number;
  passengers: number;
  children: boolean;
};
export async function demand(carrier: string | null, vehicle: string) {
  let seats = 200,
    children = true;
  if (carrier) {
    const info = (
      await pool.query(
        `SELECT p.children_allowed, max(v.seats) seats FROM carrier_profiles p JOIN carrier_vehicles v ON v.user_id=p.user_id WHERE p.user_id=$1 AND p.status='approved' AND ($2='' OR v.id::text=$2) GROUP BY p.children_allowed`,
        [carrier, vehicle],
      )
    ).rows[0];
    if (!info) return null;
    seats = info.seats;
    children = info.children_allowed;
  }
  const active = await pool.query<WindowRow>(
    `SELECT origin,destination,from_key,to_key,trip_day::text AS "day",passengers,children,
 ceil(extract(epoch from ((greatest(earliest,now()) AT TIME ZONE 'Europe/Moscow')-trip_day::timestamp))/60)::int AS lo,
 floor(extract(epoch from ((latest AT TIME ZONE 'Europe/Moscow')-trip_day::timestamp))/60)::int AS hi
 FROM route_watches WHERE latest>now() AND passengers<=$1 AND (NOT children OR $2) ORDER BY trip_day,id`,
    [seats, children],
  );
  const groups = new Map<string, WindowRow[]>();
  for (const w of active.rows) {
    if (w.lo > w.hi) continue;
    const key = JSON.stringify([w.from_key, w.to_key, w.day]);
    const list = groups.get(key) || [];
    list.push(w);
    groups.set(key, list);
  }
  return Array.from(groups.values(), (list) => {
    const events = new Map<number, number>();
    for (const w of list) {
      events.set(w.lo, (events.get(w.lo) || 0) + 1);
      events.set(w.hi + 1, (events.get(w.hi + 1) || 0) - 1);
    }
    const times = [...events.keys()].sort((a, b) => a - b);
    const hours = Array<number>(24).fill(0);
    let total = 0,
      best = 0,
      start = 0,
      end = 0;
    for (let i = 0; i < times.length - 1; i++) {
      const t = times[i],
        last = times[i + 1] - 1;
      total += events.get(t)!;
      if (total > best) {
        best = total;
        start = t;
        end = last;
      }
      for (let h = Math.floor(t / 60); h <= Math.floor(last / 60); h++)
        hours[h] = Math.max(hours[h], total);
    }
    const peak = list.filter((w) => w.lo <= start && w.hi >= start);
    const { origin, destination, day } = list[0];
    return {
      origin,
      destination,
      day,
      hours,
      best,
      start,
      end,
      count: list.length,
      capacity: Math.max(...peak.map((w) => w.passengers)),
      children: peak.some((w) => w.children),
    };
  }).sort((a, b) => b.best - a.best || a.day.localeCompare(b.day));
}

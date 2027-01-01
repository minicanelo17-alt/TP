import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { ownerLoggedIn } from "@/lib/owner-auth";
import { publicCompanies } from "@/lib/return-catalog";
import { normalizeCityKey, parseAddressEndpoint } from "@/lib/types";
import { after } from "next/server";
import { notify, customerDealsLink, carrierDealsLink } from "@/lib/order-chat";
import { recordConsent } from "@/lib/consent";
const res = (d: object, status = 200) =>
  Response.json(d, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const bad = (error = "Условия изменились. Обновите данные.", status = 409) =>
  res({ error }, status);
const active =
  "o.status in ('approved','pending','paid') AND o.customer_user_id IS NOT NULL AND o.carrier_completed_at IS NULL AND o.customer_issue_at IS NULL";
const free = `NOT EXISTS(SELECT 1 FROM return_trips t WHERE t.vehicle=v.id AND t.booking IS NOT NULL AND t.departure BETWEEN now()-interval '1 hour' AND now()+interval '1 hour') AND NOT EXISTS(SELECT 1 FROM fleet_runs f WHERE f.vehicle=v.id AND f.ended IS NULL AND now() BETWEEN f.started AND f.expires) AND NOT (p.unavailable_dates ? to_char(now() AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD'))`;
const near = `SELECT p.company_name,p.user_id,v.seats,v.model,p.children_allowed,u.email,h.phone,
round(d.view_lat::numeric,1)::float8 lat,round(d.view_lon::numeric,1)::float8 lon
FROM fleet_devices d JOIN fleet_sources s ON d.carrier=s.carrier AND NOT s.blocked
JOIN carrier_vehicles v ON d.vehicle=v.id AND d.carrier=v.user_id JOIN (${publicCompanies}) p ON v.user_id=p.user_id JOIN users u ON u.id=p.user_id JOIN carrier_profiles h ON h.user_id=p.user_id
WHERE d.nearby_until>now() AND d.view_until>now() AND d.last_fix>now()-interval '5 min' AND d.view_lat IS NOT NULL AND d.view_lon IS NOT NULL AND ${free}`;
const score = `SELECT o.carrier_user_id, count(*)::int samples,round(100*avg((a.arrived<=a.planned+interval '5 min')::int))::int percent FROM dispatch_arrivals a JOIN carrier_orders o ON o.id=a.job WHERE a.arrived IS NOT NULL AND a.planned<=now() AND a.planned>now()-interval '90 days' AND o.status='completed' GROUP BY o.carrier_user_id`;
function valid(x: unknown, y: unknown) {
  return (
    typeof x === "number" &&
    typeof y === "number" &&
    Math.abs(x) <= 85 &&
    Math.abs(y) <= 180
  );
}
function dist(x: number, y: number, a: number, b: number) {
  const k = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((a - x) * k) / 2) ** 2 +
            Math.cos(x * k) *
              Math.cos(a * k) *
              Math.sin(((b - y) * k) / 2) ** 2,
        ),
      ),
    )
  );
}
const cities = (s: string) => {
  const city = parseAddressEndpoint(s).city.split(",")[0];
  return /^[\p{L} .'-]{1,75}$/u.test(city) ? city : "Уточните город";
};
const callFields = `c.id,c.urgent,c.until_at,c.selected,o.origin,o.destination,o.passengers,o.trip_date,o.trip_time,o.status,o.is_children_trip,o.id AS job,o.carrier_user_id,o.customer_user_id, o.customer_reported_paid_at IS NOT NULL AS reported`;
const open = `FROM dispatch_calls c JOIN carrier_orders o ON o.id=c.job WHERE NOT c.closed AND c.until_at>now() AND ${active}`;
const bids = `SELECT b.call_id,b.id,b.price,p.company_name,v.model,v.seats,h.phone,b.partner,s.samples,s.percent FROM dispatch_bids b JOIN carrier_vehicles v ON v.id=b.vehicle AND v.user_id=b.partner JOIN (${publicCompanies}) p ON p.user_id=b.partner JOIN carrier_profiles h ON h.user_id=b.partner LEFT JOIN (${score}) s ON s.carrier_user_id=b.partner`;
export async function GET(req: Request) {
  const admin = new URL(req.url).searchParams.has("owner");
  const u = await getCurrentUser();
  if (admin) {
    if (!(await ownerLoggedIn())) return bad("Нет доступа", 403);
    return res({
      calls: (
        await pool.query(
          `SELECT c.id,c.urgent,c.until_at,o.carrier_name,o.id AS job,c.selected,(SELECT count(*) FROM dispatch_bids WHERE call_id=c.id) AS responses ${open} ORDER BY c.urgent DESC,c.id DESC`,
        )
      ).rows,
      stats: (
        await pool.query(
          `SELECT s.percent,s.samples,h.company_name FROM (${score}) s JOIN carrier_profiles h ON h.user_id=s.carrier_user_id ORDER BY s.percent DESC`,
        )
      ).rows,
    });
  }
  if (!u) return bad("Войдите в кабинет", 403);
  const car = u.role === "carrier";
  const jobs = (
    await pool.query(
      `SELECT o.id,o.origin,o.destination,o.trip_date,o.trip_time,o.status,o.amount,o.passengers,o.carrier_name,o.customer_reported_paid_at IS NOT NULL AS reported,a.arrived,a.planned,s.samples,s.percent FROM carrier_orders o LEFT JOIN dispatch_arrivals a ON a.job=o.id LEFT JOIN (${score}) s ON s.carrier_user_id=o.carrier_user_id WHERE o.${car ? "carrier_user_id" : "customer_user_id"}=$1 AND ${active} ORDER BY o.trip_date DESC`,
      [u.id],
    )
  ).rows;
  const vehicles = car
    ? (
        await pool.query(
          `SELECT v.id,v.model,v.seats,d.nearby_until,d.view_until>now() AS watching,d.last_fix FROM carrier_vehicles v LEFT JOIN fleet_devices d ON d.vehicle=v.id AND d.carrier=v.user_id WHERE v.user_id=$1 ORDER BY v.model`,
          [u.id],
        )
      ).rows
    : [];
  const profile = car
    ? (
        await pool.query(
          `SELECT * FROM (${publicCompanies}) p WHERE user_id=$1`,
          [u.id],
        )
      ).rows[0]
    : null;
  const list = (
    await pool.query(
      `SELECT ${callFields} ${open} AND (o.${car ? "carrier_user_id" : "customer_user_id"}=$1 OR $2) ORDER BY c.urgent DESC,c.id DESC`,
      [u.id, !!profile],
    )
  ).rows;
  const offers = (
    await pool.query(`${bids} WHERE b.call_id=ANY($1::int[])`, [
      list.map((r) => r.id),
    ])
  ).rows;
  const calls = list.flatMap((r) => {
    const own = car && r.carrier_user_id === u.id;
    const incoming = car && !own;
    const all = offers.filter((b) => b.call_id === r.id);
    const mine = all.find((b) => b.partner === u.id);
    if (
      incoming &&
      !mine &&
      (!vehicles.some((v) => v.seats >= r.passengers) ||
        (r.is_children_trip && !profile?.children_allowed) ||
        r.selected)
    )
      return [];
    if (!car && (!r.selected || !all.some((b) => b.id === r.selected)))
      return [];
    return [
      {
        id: r.id,
        urgent: r.urgent,
        until_at: r.until_at,
        selected: r.selected,
        origin: incoming ? cities(r.origin) : r.origin,
        destination: incoming ? cities(r.destination) : r.destination,
        passengers: r.passengers,
        trip_date: r.trip_date,
        trip_time: r.trip_time,
        children: r.is_children_trip,
        manual: r.status === "paid" || r.reported,
        job: incoming ? null : r.job,
        incoming,
        offers: all
          .filter(
            (b) => own || (incoming ? b.partner === u.id : b.id === r.selected),
          )
          .map(({ partner, ...b }) => b),
      },
    ];
  });
  if (!car) return res({ calls, jobs });
  const stats = (
    await pool.query(
      `SELECT samples,percent FROM (${score}) s WHERE carrier_user_id=$1`,
      [u.id],
    )
  ).rows;
  const chains = [];
  if (profile) {
    const legs = (
      await pool.query(
        `SELECT f.vehicle,f.order_id,v.model,v.seats,f.expires,o.origin,o.destination FROM fleet_runs f JOIN carrier_orders o ON o.id=f.order_id JOIN carrier_vehicles v ON f.vehicle=v.id WHERE f.carrier=$1 AND f.ended IS NULL AND f.expires>now() ORDER BY f.expires LIMIT 100`,
        [u.id],
      )
    ).rows;
    const tenders = (
      await pool.query(
        `SELECT t.id,t.origin,t.destination,t.passengers,t.trip_date,t.trip_time FROM route_tenders t WHERE t.status='open' AND t.invited IS NULL AND t.trip_date>=to_char(now() AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD') AND (NOT t.is_children_trip OR $1) AND NOT EXISTS(SELECT 1 FROM tender_offers b WHERE b.tender_id=t.id AND b.carrier_user_id=$2) ORDER BY t.trip_date,t.trip_time LIMIT 500`,
        [profile.children_allowed, u.id],
      )
    ).rows;
    const busy = (
      await pool.query(
        "SELECT vehicle,started,expires FROM fleet_runs WHERE carrier=$1 AND ended IS NULL AND expires>now()",
        [u.id],
      )
    ).rows;
    for (const l of legs)
      for (const t of tenders) {
        const at = Date.parse(t.trip_date + "T" + t.trip_time + "+03:00"),
          gap = Math.floor((at - l.expires.getTime()) / 60000);
        if (
          !(gap >= 60 && gap <= 1440) ||
          t.passengers > l.seats ||
          normalizeCityKey(l.destination) !== normalizeCityKey(t.origin) ||
          busy.some(
            (b) =>
              b.vehicle === l.vehicle &&
              b.started.getTime() <= at &&
              b.expires > l.expires,
          )
        )
          continue;
        chains.push({
          job: l.order_id,
          model: l.model,
          next: t.id,
          from: cities(l.origin),
          via: cities(t.origin),
          to: cities(t.destination),
          gap,
          at,
          back: normalizeCityKey(l.origin) === normalizeCityKey(t.destination),
          passengers: t.passengers,
        });
      }
  }
  return res({
    jobs,
    vehicles,
    stats,
    calls,
    listed: !!profile,
    chains: chains
      .sort((a, b) => Number(b.back) - Number(a.back) || a.gap - b.gap)
      .slice(0, 30),
  });
}
export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (
    !u ||
    req.headers.get("sec-fetch-site") === "cross-site" ||
    !req.headers.get("content-type")?.includes("application/json")
  )
    return bad("Нет доступа", 403);
  const car = u.role === "carrier";
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== "string") return bad();
  const { action, lat, lon, price } = b,
    id = Number(b.id);
  if (action === "near") {
    if (
      !valid(lat, lon) ||
      !Number.isInteger(b.seats) ||
      b.seats < 1 ||
      b.seats > 200
    )
      return bad("Проверьте место и число мест");
    const rows = (
      await pool.query(
        `SELECT n.company_name,n.phone,n.model,n.seats,n.lat,n.lon,s.samples,s.percent FROM (${near}) n LEFT JOIN (${score}) s ON s.carrier_user_id=n.user_id WHERE n.seats>=$1 AND n.user_id<>$2 AND (NOT $3::boolean OR n.children_allowed)`,
        [b.seats, u.id, !!b.children],
      )
    ).rows;
    return res({
      found: rows
        .map(({ lat: x, lon: y, ...v }) => ({
          ...v,
          km: Math.max(10, 10 * Math.ceil(dist(lat, lon, x, y) / 10)),
        }))
        .filter((v) => v.km <= 100)
        .sort((a, b) => a.km - b.km)
        .slice(0, 40),
    });
  }
  if (action === "share" && car) {
    const r = await pool.query(
      `UPDATE fleet_devices SET nearby_until=CASE WHEN $3 THEN least(view_until,now()+interval '2 hours') END WHERE carrier=$1 AND vehicle::text=$2 AND (NOT $3 OR view_until>now() AND EXISTS(SELECT 1 FROM (${publicCompanies}) p WHERE p.user_id=$1))`,
      [u.id, b.vehicle, b.enabled === true],
    );
    return r.rowCount
      ? res({ ok: true })
      : bad(
          "Нужны опубликованная карточка и включённый просмотр ТС по ГЛОНАСС.",
        );
  }
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) return bad();
  if (action === "pin" && !car && valid(lat, lon)) {
    const r = await pool.query(
      `INSERT INTO dispatch_arrivals(job,lat,lon,planned) SELECT o.id,$3,$4,(o.trip_date||' '||o.trip_time)::timestamp AT TIME ZONE 'Europe/Moscow' FROM carrier_orders o WHERE o.id=$1 AND o.customer_user_id=$2 AND o.status IN ('approved','paid') AND (o.trip_date||' '||o.trip_time)::timestamp AT TIME ZONE 'Europe/Moscow'>now()+interval '30 minutes' ON CONFLICT(job) DO UPDATE SET lat=$3,lon=$4,created=now() WHERE dispatch_arrivals.arrived IS NULL`,
      [id, u.id, lat, lon],
    );
    return r.rowCount
      ? res({ ok: true })
      : bad("Укажите точку минимум за 30 минут до подтверждённой подачи.");
  }
  const c = await pool.connect();
  let committed = false;
  try {
    await c.query("BEGIN");
    const mail: { email: string; title: string; link: string }[] = [];
    const finish = async (order?: number) => {
      await c.query("COMMIT");
      committed = true;
      after(async () => {
        await Promise.allSettled(
          mail.map((m) =>
            notify(m.email, "TransPort · " + m.title, [m.title, m.link]),
          ),
        );
      });
      return res({ ok: true, order, recipients: mail.length });
    };
    if (action === "call" && car) {
      const urgent = b.urgent === true;
      const o = (
        await c.query(
          `SELECT o.* FROM carrier_orders o JOIN (${publicCompanies}) p ON p.user_id=o.carrier_user_id WHERE o.id=$1 AND o.carrier_user_id=$2 AND ${active} FOR UPDATE OF o`,
          [id, u.id],
        )
      ).rows[0];
      if (
        !o ||
        (!urgent && (o.status === "paid" || o.customer_reported_paid_at)) ||
        b.consent !== true
      )
        return bad(
          "Для передачи нужен неоплаченный заказ и согласие на публикацию",
        );
      await c.query(
        "UPDATE dispatch_calls SET closed=true WHERE job=$1 AND until_at<=now()",
        [id],
      );
      if (
        (
          await c.query(
            "SELECT 1 FROM dispatch_calls WHERE job=$1 AND (NOT closed OR opened>now()-interval '10 minutes')",
            [id],
          )
        ).rowCount
      )
        return bad(
          "По заказу уже открывали запрос. Повтор возможен через 10 минут.",
        );
      await c.query(
        "INSERT INTO dispatch_calls(job,urgent,until_at) VALUES($1,$2,now()+case when $2 then interval '2 hours' else interval '2 days' end)",
        [id, urgent],
      );
      if (urgent) {
        if (!valid(lat, lon)) return bad("Укажите место замены");
        const rows = (
          await c.query(
            near +
              " AND v.seats>=$1 AND v.user_id<>$2 AND (NOT $3::boolean OR p.children_allowed)",
            [o.passengers, u.id, o.is_children_trip],
          )
        ).rows;
        const closest = rows
          .map((v) => ({ ...v, km: dist(lat, lon, v.lat, v.lon) }))
          .filter((v) => v.km <= 100)
          .sort((a, b) => a.km - b.km);
        for (const email of [
          ...new Set<string>(closest.map((v) => v.email)),
        ].slice(0, 8))
          mail.push({
            email,
            title: "Нужна срочная замена автобуса рядом с вами",
            link: carrierDealsLink() + "#dispatch",
          });
      }
      return await finish();
    }
    const r = (
      await c.query(
        `SELECT ${callFields},o.amount ${open} AND c.id=$1 FOR UPDATE OF c,o`,
        [id],
      )
    ).rows[0];
    if (!r) return bad();
    const tell = async (uid: string, title: string, client = false) => {
      const a = (await c.query("SELECT email FROM users WHERE id=$1", [uid]))
        .rows[0];
      if (a)
        mail.push({
          email: a.email,
          title,
          link: client ? customerDealsLink() : carrierDealsLink() + "#dispatch",
        });
    };
    if (action === "cancel" && car && r.carrier_user_id === u.id) {
      await c.query("UPDATE dispatch_calls SET closed=true WHERE id=$1", [id]);
      return await finish();
    }
    if (
      action === "bid" &&
      car &&
      r.carrier_user_id !== u.id &&
      !r.selected &&
      Number.isInteger(price) &&
      price >= 100 &&
      price <= 50000000
    ) {
      const q = await c.query(
        `INSERT INTO dispatch_bids(call_id,partner,vehicle,price) SELECT $1,$2,v.id,$3 FROM carrier_vehicles v JOIN (${publicCompanies}) p ON p.user_id=v.user_id WHERE v.id::text=$4 AND v.user_id=$2 AND v.seats>=$5 AND (NOT $6::boolean OR p.children_allowed) AND (NOT $7::boolean OR ${free}) ON CONFLICT DO NOTHING`,
        [
          id,
          u.id,
          price,
          b.vehicle,
          r.passengers,
          r.is_children_trip,
          r.urgent,
        ],
      );
      if (!q.rowCount)
        return bad(
          "Проверьте доступность машины, вместимость и предыдущие отклики.",
        );
      await tell(r.carrier_user_id, "Получен отклик на запрос №" + id);
      return await finish();
    }
    if (action === "withdraw" && car) {
      const withdrawn = await c.query(
        "DELETE FROM dispatch_bids WHERE call_id=$1 AND partner=$2 AND id=$3 RETURNING id",
        [id, u.id, b.bid],
      );
      if (!withdrawn.rowCount) return bad();
      if (r.selected === b.bid) {
        await c.query("UPDATE dispatch_calls SET selected=NULL WHERE id=$1", [
          id,
        ]);
        await tell(
          r.customer_user_id,
          "Партнёр отозвал предложение. Ваш заказ сохранён",
          true,
        );
      }
      await tell(
        r.carrier_user_id,
        "Партнёр отозвал предложение по запросу №" + id,
      );
      return await finish();
    }
    if (
      action === "decline" &&
      !car &&
      r.customer_user_id === u.id &&
      r.selected &&
      r.selected === b.bid
    ) {
      await c.query("UPDATE dispatch_calls SET closed=true WHERE id=$1", [id]);
      await tell(r.carrier_user_id, "Заказчик отклонил замену №" + id);
      return await finish();
    }
    const offer = (
      await c.query(
        bids +
          " WHERE b.call_id=$1 AND b.id=$2 AND v.seats>=$3 AND (NOT $4::boolean OR p.children_allowed) AND (NOT $5::boolean OR " +
          free +
          ")",
        [id, b.bid, r.passengers, r.is_children_trip, r.urgent],
      )
    ).rows[0];
    if (!offer || r.status === "paid" || r.reported) return bad();
    if (
      action === "choose" &&
      car &&
      r.carrier_user_id === u.id &&
      !r.selected
    ) {
      await c.query("UPDATE dispatch_calls SET selected=$2 WHERE id=$1", [
        id,
        offer.id,
      ]);
      await tell(
        r.customer_user_id,
        "Подтвердите замену по заявке №" + r.job,
        true,
      );
      return await finish();
    }
    if (
      action === "accept" &&
      !car &&
      r.customer_user_id === u.id &&
      r.selected === offer.id &&
      price === offer.price &&
      b.consent === true
    ) {
      const created = (
        await c.query(
          `INSERT INTO carrier_orders(carrier_user_id,carrier_id,carrier_name,customer_user_id,origin,destination,trip_date,trip_time,passengers,contact_name,phone,email,is_children_trip,amount,notes)
 SELECT p.user_id,p.card,p.company_name,o.customer_user_id,o.origin,o.destination,o.trip_date,o.trip_time,o.passengers,o.contact_name,o.phone,o.email,o.is_children_trip,$3,$4 FROM carrier_orders o JOIN (${publicCompanies}) p ON p.user_id=$2 WHERE o.id=$1 RETURNING id`,
          [
            r.job,
            offer.partner,
            price,
            "Замена по заявке №" + r.job + " · " + offer.model,
          ],
        )
      ).rows[0];
      await c.query("UPDATE return_trips SET closed=true WHERE booking=$1", [
        r.job,
      ]);
      await c.query(
        "UPDATE carrier_orders SET status='cancelled',updated_at=now() WHERE id=$1",
        [r.job],
      );
      await c.query(
        "UPDATE dispatch_calls SET closed=true,replacement=$2 WHERE id=$1",
        [id, created.id],
      );
      await c.query(
        "INSERT INTO carrier_order_messages(order_id,sender_role,sender_name,body) VALUES ($1,'customer','Заказчик',$2)",
        [
          created.id,
          "Согласована замена · " +
            offer.model +
            " · " +
            price +
            " ₽. Подтвердите новую заявку.",
        ],
      );
      await tell(offer.partner, "Новая заявка на замену №" + created.id);
      await tell(r.carrier_user_id, "Замена согласована по заявке №" + r.job);
      await recordConsent(req, "booking", { userId: u.id, email: u.email }, [
        "contacts_to_carrier",
        "dispatch_" + id + "_" + offer.id,
      ]);
      return await finish(created.id);
    }
    return bad("Нет доступа", 403);
  } catch {
    return bad();
  } finally {
    if (!committed) await c.query("ROLLBACK").catch(() => {});
    c.release();
  }
}

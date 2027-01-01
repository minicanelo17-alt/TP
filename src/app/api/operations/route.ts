import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import {
  hasConsent,
  hasPublicationConsent,
  recordConsent,
} from "@/lib/consent";
import { ownerLoggedIn } from "@/lib/owner-auth";

const json = (data: object, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const bad = (error = "Действие недоступно", status = 400) =>
  json({ error }, status);
const directory = `SELECT c.id,p.user_id,p.company_name,p.cities,p.children_allowed FROM catalog_entries c JOIN carrier_profiles p ON p.user_id::text=c.data->>'ownerUserId' WHERE c.hidden=0 AND coalesce(c.data->>'status','active')='active' AND p.status='approved' AND coalesce(c.data->>'demo','false')!='true'`;
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const u = await getCurrentUser();
  const mode = params.get("mode");
  if (mode === "prices" && (u || (await ownerLoggedIn()))) {
    const rows = (
      await pool.query(`WITH quotes AS (
 SELECT lower(translate(trim(split_part(t.origin,',',1)),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё','абвгдеежзийклмнопрстуфхцчшщъыьэюяе')) a, lower(translate(trim(split_part(t.destination,',',1)),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё','абвгдеежзийклмнопрстуфхцчшщъыьэюяе')) b,
 CASE WHEN t.passengers<=8 THEN '1–8' WHEN t.passengers<=20 THEN '9–20' WHEN t.passengers<=50 THEN '21–50' ELSE '51+' END AS capacity,
 o.price,o.carrier_user_id,t.id
 FROM tender_offers o JOIN route_tenders t ON t.id=o.tender_id WHERE t.invited IS NULL AND o.created_at>now()-interval '90 days')
 SELECT a,b,capacity,count(*)::int n,round(percentile_cont(0.5) within group(order by price))::int median,
 round(percentile_cont(0.25) within group(order by price))::int low,round(percentile_cont(0.75) within group(order by price))::int high
 FROM quotes WHERE a COLLATE "C" ~ '^[а-яa-z -]{2,45}$' AND b COLLATE "C" ~ '^[а-яa-z -]{2,45}$'
 GROUP BY a,b,capacity HAVING count(*)>=5 AND count(distinct carrier_user_id)>=3 AND count(distinct id)>=3 ORDER BY n DESC LIMIT 200`)
    ).rows;
    return json({ rows });
  }
  if (!u) return bad("Войдите в кабинет", 403);
  if (mode === "docs") {
    const id = Number(params.get("order"));
    if (!Number.isSafeInteger(id)) return bad();
    return json({
      rows: (
        await pool.query(
          `SELECT a.id,a.file_name,a.uploader_role,d.decision,d.note,d.decided_at FROM order_attachments a JOIN carrier_orders o ON a.order_id=o.id LEFT JOIN document_reviews d ON d.attachment=a.id WHERE o.id=$1 AND $2 IN (o.carrier_user_id,o.customer_user_id) ORDER BY a.created_at DESC`,
          [id, u.id],
        )
      ).rows,
    });
  }
  if (u.role !== "customer") return bad("Только для заказчиков", 403);
  const companies = (
    await pool.query(directory + " ORDER BY p.company_name")
  ).rows.map(({ id, company_name, cities, children_allowed }) => ({
    id,
    company_name,
    cities,
    children_allowed,
  }));
  const bids = (
    await pool.query(
      `SELECT t.id,t.origin,t.destination,t.status,t.trip_date,t.trip_time,t.award_order,cardinality(t.invited) AS total,
 coalesce((SELECT json_agg(json_build_object('id',f.id,'company',f.carrier_name,'vehicle',f.vehicle_proposed,'price',f.price,'comment',f.comment,'status',f.status) ORDER BY f.price) FROM tender_offers f WHERE f.tender_id=t.id),'[]') offers FROM route_tenders t WHERE t.invited IS NOT NULL AND t.customer_user_id=$1 ORDER BY t.id DESC`,
      [u.id],
    )
  ).rows;
  return json({ companies, bids });
}
export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (
    !u ||
    !req.headers.get("content-type")?.includes("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return bad("Нет доступа", 403);
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return bad();
  const str = (key: string, max = 180) =>
    typeof b[key] === "string" ? b[key].trim().slice(0, max) : "";
  if (b.action === "review") {
    const note = str("note", 500);
    if (
      !["approved", "revision"].includes(b.decision) ||
      !/^([0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(b.id) ||
      (b.decision === "revision" && !note)
    )
      return bad("Укажите причину возврата");
    const r = await pool.query(
      `INSERT INTO document_reviews(attachment,actor,decision,note)
 SELECT a.id,$2,$3,$4 FROM order_attachments a JOIN carrier_orders o ON o.id=a.order_id
 WHERE a.id=$1 AND ((o.customer_user_id=$2 AND a.uploader_role='carrier') OR (o.carrier_user_id=$2 AND a.uploader_role='customer'))
 ON CONFLICT DO NOTHING`,
      [b.id, u.id, b.decision, note],
    );
    return r.rowCount
      ? json({ ok: true })
      : bad("Файл недоступен или уже рассмотрен", 409);
  }
  if (u.role !== "customer") return bad("Только для заказчиков", 403);
  if (b.action === "invite") {
    const ids = b.invited;
    const date = str("date"),
      time = str("time"),
      p = Number(b.passengers),
      children = !!b.children;
    const start = Date.parse(date + "T" + time + ":00+03:00");
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 50 ||
      !ids.every(Number.isSafeInteger) ||
      !str("origin") ||
      !str("destination") ||
      !str("organization") ||
      !str("phone") ||
      !str("contactName") ||
      !Number.isInteger(p) ||
      p < 1 ||
      p > 200 ||
      !hasConsent(b) ||
      !hasPublicationConsent(b)
    )
      return bad("Проверьте данные и приглашения");
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !(start > Date.now()) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      return bad("Укажите будущую дату и время по Москве");
    const targets = (
      await pool.query(
        directory +
          " AND c.id=ANY($1::int[]) AND (NOT $2 OR p.children_allowed)",
        [ids, children],
      )
    ).rows.map((x) => x.user_id);
    if (targets.length !== ids.length || new Set(targets).size !== ids.length)
      return bad("Обновите список приглашённых компаний");
    const result = await pool.query(
      `INSERT INTO route_tenders(customer_user_id,origin,destination,trip_date,trip_time,passengers,organization,contact_name,phone,email,invited,is_children_trip,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [
        u.id,
        str("origin"),
        str("destination"),
        date,
        time,
        p,
        str("organization", 150),
        str("contactName", 120),
        str("phone", 40),
        u.email,
        targets,
        children,
        str("notes", 1000),
      ],
    );
    await recordConsent(req, "tender", { userId: u.id, email: u.email }, [
      "invited_carriers",
    ]);
    return json(result.rows[0], 201);
  }
  if (!["award", "close"].includes(b.action) || !Number.isSafeInteger(b.id))
    return bad();
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const t = (
      await c.query(
        "SELECT * FROM route_tenders WHERE id=$1 AND customer_user_id=$2 AND status='open' FOR UPDATE",
        [b.id, u.id],
      )
    ).rows[0];
    if (!t) {
      await c.query("ROLLBACK");
      return bad("Тендер недоступен", 409);
    }
    let order = null;
    if (b.action === "award") {
      const f = (
        await c.query(
          `SELECT f.*,p.id AS card FROM tender_offers f JOIN (${directory}) p ON p.user_id=f.carrier_user_id WHERE f.tender_id=$1 AND f.id=$2 AND ($3::uuid[] IS NULL OR f.carrier_user_id=ANY($3::uuid[])) AND (NOT $4 OR p.children_allowed)`,
          [t.id, b.offer, t.invited, t.is_children_trip],
        )
      ).rows[0];
      if (
        !f ||
        f.price !== b.price ||
        f.vehicle_proposed !== b.vehicle ||
        f.comment !== b.comment ||
        !(Date.parse(t.trip_date + "T" + t.trip_time + ":00+03:00") > Date.now())
      ) {
        await c.query("ROLLBACK");
        return bad("Проверьте дату и обновите предложения", 409);
      }
      order = (
        await c.query(
          `INSERT INTO carrier_orders(carrier_user_id,carrier_id,carrier_name,customer_user_id,origin,destination,trip_date,trip_time,passengers,contact_name,phone,email,organization,notes,is_children_trip,amount)
 SELECT $2,$3,$4,customer_user_id,origin,destination,trip_date,trip_time,passengers,contact_name,phone,email,organization,notes,is_children_trip,$5 FROM route_tenders WHERE id=$1 RETURNING id`,
          [t.id, f.carrier_user_id, f.card, f.carrier_name, f.price],
        )
      ).rows[0].id;
      await c.query(
        "INSERT INTO carrier_order_messages(order_id,sender_role,sender_name,body) VALUES($1,'system','TransPort',$2)",
        [
          order,
          "Тендер №" +
            t.id +
            " · " +
            f.vehicle_proposed +
            " · " +
            f.price +
            " ₽ · " +
            f.comment,
        ],
      );
    }
    await c.query(
      "UPDATE tender_offers SET status=CASE WHEN id=$2 THEN 'accepted' ELSE 'declined' END WHERE tender_id=$1",
      [t.id, order ? b.offer : null],
    );
    await c.query(
      "UPDATE route_tenders SET status=$2,award_order=$3 WHERE id=$1",
      [t.id, order ? "accepted" : "closed", order],
    );
    await c.query("COMMIT");
    return json({ order });
  } catch {
    await c.query("ROLLBACK");
    return bad("Не удалось завершить тендер", 409);
  } finally {
    c.release();
  }
}

import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { publicCompanies } from "@/lib/return-catalog";
import { punctuality } from "@/lib/punctuality";
const out = (d: object, status = 200) =>
  Response.json(d, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const bad = (error: string, status = 400) => out({ error }, status);
export async function GET(req: Request) {
  const u = await getCurrentUser();
  if (u?.role !== "customer") return bad("Войдите как заказчик", 403);
  const saved = (
    await pool.query(
      "select card from customer_favorites where customer=$1 order by added desc",
      [u.id],
    )
  ).rows.map((x) => x.card);
  if (new URL(req.url).searchParams.has("favorites")) return out({ saved });
  const orders = (
    await pool.query(
      `select o.id,o.origin,o.destination,o.trip_date as day,o.trip_time as time,o.status,o.amount,o.carrier_name as company,o.carrier_id as card,o.passengers,o.is_children_trip as kids,o.organization,o.phone,o.contact_name as contact,o.customer_reported_paid_at as reported,o.customer_issue_at as issue,o.carrier_completed_at as finished,o.completed_at as completed,o.updated_at as updated,
 (select count(*)::int from carrier_order_messages m where m.order_id=o.id and m.sender_role='carrier' and m.id>o.customer_seen) unread,
 (select left(body,200) from carrier_order_messages m where m.order_id=o.id order by m.id desc limit 1) preview,
 (select offer_amount from carrier_order_messages m where m.order_id=o.id and offer_amount>0 order by m.id desc limit 1) invoice,
 coalesce((select json_agg(json_build_object('id',a.id,'fileName',a.file_name,'sizeBytes',a.size_bytes,'mimeType',a.mime_type,'url','/api/orders/files/'||a.id)) from order_attachments a where a.order_id=o.id),'[]') files
 from carrier_orders o where o.customer_user_id=$1 order by o.updated_at desc,o.id desc`,
      [u.id],
    )
  ).rows;
  const companies = (
    await pool.query(`select p.card,p.company_name as name,p.children_allowed as kids,h.cities,s.percent,s.samples,
 (select round(avg((cleanliness+driving+politeness+punctuality)/4.0),1)::float from carrier_reviews where carrier_id=p.card) rating,
 exists(select 1 from fleet_devices d join fleet_sources f on f.carrier=d.carrier where d.carrier=p.user_id and not f.blocked) as tracking
 from (${publicCompanies}) p join carrier_profiles h on h.user_id=p.user_id left join (${punctuality}) s on s.carrier_user_id=p.user_id order by p.company_name`)
  ).rows;
  const tenders = (
    await pool.query(
      `select t.id,t.origin,t.destination,t.trip_date as day,t.trip_time as time,t.passengers,t.status,t.award_order as award,cardinality(t.invited) as invited,
 coalesce((select json_agg(json_build_object('id',f.id,'company',f.carrier_name,'vehicle',f.vehicle_proposed,'price',f.price,'comment',f.comment,'status',f.status,'card',p.card) order by f.price) from tender_offers f left join (${publicCompanies}) p on p.user_id=f.carrier_user_id where f.tender_id=t.id),'[]') offers from route_tenders t where t.customer_user_id=$1 order by t.id desc`,
      [u.id],
    )
  ).rows;
  const replacements = (
    await pool.query(
      "SELECT count(*)::int AS n FROM dispatch_calls c JOIN carrier_orders o ON o.id=c.job JOIN dispatch_bids b ON b.id=c.selected WHERE o.customer_user_id=$1 AND o.status in ('pending','approved') AND o.customer_reported_paid_at IS NULL AND NOT c.closed AND c.until_at>now()",
      [u.id],
    )
  ).rows[0].n;
  return out({ saved, orders, companies, tenders, user: u, replacements });
}
export async function POST(req: Request) {
  const u = await getCurrentUser();
  if (
    u?.role !== "customer" ||
    req.headers.get("sec-fetch-site") === "cross-site" ||
    !req.headers.get("content-type")?.includes("application/json")
  )
    return bad("Нет доступа", 403);
  const b = await req.json().catch(() => null);
  if (!b) return bad("Проверьте данные");
  if (b.action === "profile") {
    const val = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const name = val(b.name),
      company = val(b.company),
      phone = val(b.phone),
      inn = val(b.inn);
    if (
      !name ||
      name.length > 120 ||
      company.length > 150 ||
      (phone && !/^[+()0-9 .-]{5,40}$/.test(phone)) ||
      (inn && !/^(\d{10}|\d{12})$/.test(inn))
    )
      return bad("Проверьте имя, номер телефона и ИНН из 10 или 12 цифр");
    await pool.query(
      "UPDATE users SET name=$2,company_name=$3,phone=$4,inn=$5 WHERE id=$1 AND role='customer'",
      [u.id, name, company || null, phone || null, inn || null],
    );
    return out({ ok: true });
  }
  const valid = (n: number) => Number.isInteger(n) && n > 0 && n <= 2147483647;
  if (b.action === "seen" && valid(b.id) && valid(b.message)) {
    const r = await pool.query(
      "UPDATE carrier_orders o SET customer_seen=greatest(customer_seen,$3) WHERE o.id=$1 AND o.customer_user_id=$2 AND EXISTS(SELECT 1 FROM carrier_order_messages m WHERE m.order_id=o.id AND m.id=$3 AND m.sender_role='carrier')",
      [b.id, u.id, b.message],
    );
    return r.rowCount ? out({ ok: true }) : bad("Чат не найден", 404);
  }
  if (b.action === "favorite" && valid(b.id) && typeof b.saved === "boolean") {
    if (b.saved) {
      const r = await pool.query(
        "insert into customer_favorites(customer,card) select $1,id from catalog_entries where id=$2 and hidden=0 and coalesce(data->>'status','active')='active' on conflict(customer,card) do update set added=now()",
        [u.id, b.id],
      );
      if (!r.rowCount) return bad("Карточка недоступна", 404);
    } else
      await pool.query(
        "delete from customer_favorites where customer=$1 and card=$2",
        [u.id, b.id],
      );
    return out({ ok: true });
  }
  return bad("Неизвестное действие");
}

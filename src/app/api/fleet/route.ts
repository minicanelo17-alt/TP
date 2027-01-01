import { systems } from "@/lib/fleet-systems";
import { createHash, randomBytes } from "node:crypto";
import { pool } from "@/db";
import { expire } from "@/lib/fleet-expiry";
import { getCurrentUser } from "@/lib/auth";
import { ownerLoggedIn } from "@/lib/owner-auth";
export const dynamic = "force-dynamic";
const json = (data: object, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const error = (error: string, status = 400) => json({ error }, status);
const denied = () => error("Доступ закрыт", 403);
async function access(req: Request) {
  const role = new URL(req.url).searchParams.get("role");
  if (role === "owner")
    return (await ownerLoggedIn()) ? { role, id: null } : null;
  const u = await getCurrentUser();
  return u && role === u.role ? { role, id: u.id } : null;
}

const active = `o.status IN ('approved','paid') AND o.carrier_completed_at IS NULL AND o.customer_issue_at IS NULL`;
export async function GET(req: Request) {
  const a = await access(req);
  if (!a) return denied();
  const owner = a.role === "owner",
    carrier = a.role === "carrier";
  await pool.query(expire);
  const response: Record<string, unknown> = { now: Date.now() };
  if (carrier || owner) {
    response.sources = (
      await pool.query(
        `SELECT s.carrier,s.blocked,s.provider,s.help_at,s.help_note,s.help_reply,s.token_hash IS NOT NULL AS connected,
 coalesce(p.company_name,u.name) AS company,count(d.vehicle)::int AS devices,
 count(d.vehicle) FILTER(WHERE d.last_fix>now()-interval '90 seconds')::int AS online,max(d.last_fix) AS last
 FROM fleet_sources s JOIN users u ON u.id=s.carrier LEFT JOIN carrier_profiles p ON p.user_id=s.carrier
 LEFT JOIN fleet_devices d ON d.carrier=s.carrier WHERE ($1::uuid IS NULL OR s.carrier=$1)
 GROUP BY s.carrier,p.company_name,u.name ORDER BY (s.help_at IS NOT NULL AND s.help_reply IS NULL) DESC,company`,
        [a.id],
      )
    ).rows;
  }
  if (owner || carrier) {
    response.registrations = (
      await pool.query(
        `SELECT q.*,v.user_id AS carrier,v.model,v.year,v.seats,coalesce(p.company_name,u.name) company,
    d.external_id,d.last_fix,s.provider,s.token_hash IS NOT NULL AS connected,s.blocked
    FROM fleet_registration q JOIN carrier_vehicles v ON v.id=q.vehicle JOIN users u ON u.id=v.user_id
    LEFT JOIN carrier_profiles p ON p.user_id=v.user_id LEFT JOIN fleet_sources s ON s.carrier=v.user_id
    LEFT JOIN fleet_devices d ON d.vehicle=v.id AND d.carrier=v.user_id
    WHERE ($1::uuid IS NULL OR v.user_id=$1) ORDER BY (q.status='new') DESC,(q.status='waiting') DESC,q.requested DESC`,
        [a.id],
      )
    ).rows;
  }
  if (carrier) {
    response.vehicles = (
      await pool.query(
        `SELECT v.id,v.model,v.seats,q.plate,d.external_id,d.last_fix,d.view_until,
 CASE WHEN d.view_until>now() AND d.last_fix>now()-interval '90 seconds' THEN d.view_lat END AS view_lat,
 CASE WHEN d.view_until>now() AND d.last_fix>now()-interval '90 seconds' THEN d.view_lon END AS view_lon FROM carrier_vehicles v LEFT JOIN fleet_registration q ON q.vehicle=v.id
 LEFT JOIN fleet_devices d ON d.vehicle=v.id AND d.carrier=v.user_id WHERE v.user_id=$1 ORDER BY v.created_at`,
        [a.id],
      )
    ).rows;
    response.orders = (
      await pool.query(
        `SELECT o.id,o.origin,o.destination,o.trip_date,o.trip_time,o.passengers,(SELECT vehicle FROM return_trips WHERE booking=o.id LIMIT 1) AS suggested,o.customer_user_id IS NOT NULL AS linked FROM carrier_orders o
 WHERE o.carrier_user_id=$1 AND ${active} ORDER BY o.trip_date DESC,o.trip_time DESC`,
        [a.id],
      )
    ).rows;
  }
  const order = Number(new URL(req.url).searchParams.get("order"));
  const allMine=a.role==="customer" && new URL(req.url).searchParams.get("scope")==="mine";
  if (!allMine && !carrier && !owner && (!Number.isSafeInteger(order) || order <= 0))
    return denied();
  const scope = owner
    ? "TRUE"
    : carrier
      ? "r.carrier=$1 AND o.carrier_user_id=$1"
      : allMine?"o.customer_user_id=$1 AND o.carrier_user_id=r.carrier AND r.ended IS NULL": "o.customer_user_id=$1 AND o.id=$2 AND o.carrier_user_id=r.carrier";
  const fields = owner
    ? `o.carrier_name,r.carrier,CASE WHEN r.dispatch AND r.ended IS NULL AND r.fix>now()-interval '90 seconds' THEN jsonb_build_object('lat',r.lat,'lon',r.lon) END AS position`
    : `r.pickup,r.vehicle,r.plate,v.year,v.seats,o.passengers, o.origin,o.destination,
 CASE WHEN r.ended IS NULL AND r.fix>now()-interval '90 seconds' THEN r.lat END AS lat,
 CASE WHEN r.ended IS NULL AND r.fix>now()-interval '90 seconds' THEN r.lon END AS lon`;
  response.runs = (
    await pool.query(
      `SELECT r.id,r.order_id,r.model,r.started,r.expires,r.ended,r.stage,r.eta,r.fix,r.events,r.dispatch,o.trip_date,o.trip_time,${fields}
 FROM fleet_runs r JOIN carrier_orders o ON o.id=r.order_id LEFT JOIN carrier_vehicles v ON v.id=r.vehicle AND v.user_id=r.carrier
 WHERE ${scope} AND ((r.ended IS NULL AND ${active} AND r.expires>now()) OR r.ended>now()-interval '30 days')
 ORDER BY r.ended DESC NULLS FIRST,r.started DESC`,
      owner ? [] : carrier||allMine ? [a.id] : [a.id, order],
    )
  ).rows;
  return json(response);
}
class Refused extends Error {}
function fail(message: string): never {
  throw new Refused(message);
}
const uuid = (v: unknown) =>
  typeof v === "string" &&
  /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v);
export async function POST(req: Request) {
  if (
    !req.headers.get("content-type")?.includes("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return denied();
  const a = await access(req);
  if (!a || a.role === "customer") return denied();
  const raw = await req.text();
  if (raw.length > 4000) return error("Слишком длинный запрос");
  const b = await Promise.resolve()
    .then(() => JSON.parse(raw))
    .catch(() => null);
  if (!b || typeof b.action !== "string") return error("Проверьте данные");
  const { action, vehicle, order, run } = b;
  const owner = a.role === "owner";
  const carrier = owner ? b.carrier : a.id;
  if (!uuid(carrier)) return denied();
  if (
    owner &&
    ![
      "block",
      "allow",
      "stop",
      "reply",
      "registerVehicle",
      "askVehicle",
    ].includes(action)
  )
    return denied();
  if (
    !owner &&
    ["block", "allow", "reply", "registerVehicle", "askVehicle"].includes(
      action,
    )
  )
    return denied();
  const c = await pool.connect();
  let token: string | undefined;
  try {
    await c.query("BEGIN");
    if (!owner || ["registerVehicle", "askVehicle"].includes(action))
      await c.query(
        "INSERT INTO fleet_sources(carrier) VALUES ($1) ON CONFLICT DO NOTHING",
        [carrier],
      );
    const source = (
      await c.query("SELECT * FROM fleet_sources WHERE carrier=$1 FOR UPDATE", [
        carrier,
      ])
    ).rows[0];
    if (!source) fail("Источник не найден");
    if (action === "allow" && !source.blocked) fail("Парк уже разблокирован");
    if (source.blocked && action !== "allow")
      fail("Подключение приостановлено владельцем площадки");
    await c.query(expire + " AND carrier=$1", [carrier]);
    const close = async (reason: string, id: number | null = null) => {
      const result = await c.query(
        `UPDATE fleet_runs SET ended=now(),stage=$2,lat=NULL,lon=NULL,fix=NULL WHERE carrier=$1 AND ended IS NULL AND ($3::int IS NULL OR id=$3)`,
        [carrier, reason, id],
      );
      if (id !== null && !result.rowCount)
        fail("Рейс уже закрыт или недоступен");
    };
    if (["registerVehicle", "askVehicle", "vehicleInfo"].includes(action)) {
      if (!uuid(vehicle) || !Number.isInteger(b.revision))
        fail("Проверьте машину");
      const row = (
        await c.query(
          "SELECT q.* FROM fleet_registration q JOIN carrier_vehicles v ON q.vehicle=v.id WHERE q.vehicle=$1 AND v.user_id=$2 FOR UPDATE",
          [vehicle, carrier],
        )
      ).rows[0];
      if (!row || row.revision !== b.revision)
        fail("Заявка изменилась. Обновите список.");
      const note = typeof b.note === "string" ? b.note.trim() : "";
      if (note.length > 500 || note.includes("\0")) fail("До 500 символов");
      if (action === "vehicleInfo") {
        const plate = String(b.plate || "")
          .toUpperCase()
          .replace(/[\s-]/g, "");
        if (!/^[А-ЯA-Z0-9]{5,12}$/.test(plate)) fail("Проверьте госномер");
        await c.query(
          "UPDATE fleet_registration SET plate=$2,details=$3,status='new',requested=now(),revision=revision+1 WHERE vehicle=$1",
          [vehicle, plate, note],
        );
      } else if (action === "askVehicle") {
        if (!note) fail("Напишите, какие данные нужны");
        await c.query(
          "UPDATE fleet_registration SET feedback=$2,status='waiting',revision=revision+1 WHERE vehicle=$1",
          [vehicle, note],
        );
      } else {
        const ext = typeof b.external === "string" ? b.external.trim() : "";
        if (!ext || ext.length > 120 || /[\x00-\x1f]/.test(ext))
          fail("Укажите ID у оператора");
        const prev = (
          await c.query(
            "SELECT external_id FROM fleet_devices WHERE vehicle=$1",
            [vehicle],
          )
        ).rows[0];
        if (
          prev &&
          prev.external_id !== ext &&
          (
            await c.query(
              "SELECT 1 FROM fleet_runs WHERE vehicle=$1 AND ended IS NULL",
              [vehicle],
            )
          ).rowCount
        )
          fail("Нельзя менять датчик назначенного ТС");
        await c.query(
          `INSERT INTO fleet_devices(vehicle,carrier,external_id) VALUES ($1,$2,$3)
         ON CONFLICT(vehicle) DO UPDATE SET external_id=$3,last_fix=NULL,view_started=NULL,view_until=NULL,view_lat=NULL,view_lon=NULL WHERE fleet_devices.external_id<>$3`,
          [vehicle, carrier, ext],
        );
        await c.query(
          "UPDATE fleet_registration SET feedback=$2,status='ready',revision=revision+1 WHERE vehicle=$1",
          [vehicle, note],
        );
      }
    } else if (action === "parkView") {
      if (
        typeof b.enabled !== "boolean" ||
        (b.enabled && (!source.token_hash || b.authorized !== true))
      )
        fail("Подключите источник и подтвердите право просмотра");
      const changed = await c.query(
        b.enabled
          ? "UPDATE fleet_devices SET view_started=now(),view_until='9999-01-01 UTC',view_lat=NULL,view_lon=NULL WHERE carrier=$1"
          : "UPDATE fleet_devices SET view_started=NULL,view_until=NULL,view_lat=NULL,view_lon=NULL WHERE carrier=$1",
        [carrier],
      );
      if (!changed.rowCount) fail("Сначала привяжите машины");
    } else if (action === "setup") {
      if (!systems.some((item) => item.id === b.provider))
        fail("Выберите систему мониторинга");
      if (source.provider !== b.provider) {
        if (source.provider && source.token_hash)
          fail("Для смены системы сначала отключите прежний источник.");
        await c.query(
          "UPDATE fleet_sources SET provider=$2,help_at=NULL,help_note=NULL,help_reply=NULL WHERE carrier=$1",
          [carrier, b.provider],
        );
      }
    } else if (
      action === "help" ||
      action === "reply" ||
      action === "withdraw"
    ) {
      if (!source.provider || b.provider !== source.provider)
        fail("Система изменилась. Обновите страницу.");
      const note = typeof b.note === "string" ? b.note.trim() : "";
      if (
        note.length > 500 ||
        /bearer\s|[a-f\d]{48}|password\s*[:=]|пароль\s*[:=]/i.test(note)
      )
        fail("Удалите ключи и пароли, оставьте до 500 знаков.");
      if (action === "help") {
        if (source.help_at && !source.help_reply)
          fail("Заявка уже отправлена.");
        await c.query(
          "UPDATE fleet_sources SET help_at=date_trunc('milliseconds',clock_timestamp()),help_note=$2,help_reply=NULL WHERE carrier=$1",
          [carrier, note],
        );
      } else {
        if (!source.help_at || source.help_at.toISOString() !== b.at)
          fail("Заявка изменилась. Обновите страницу.");
        if (action === "reply") {
          if (!note) fail("Введите ответ.");
          await c.query(
            "UPDATE fleet_sources SET help_reply=$2 WHERE carrier=$1",
            [carrier, note],
          );
        } else
          await c.query(
            "UPDATE fleet_sources SET help_at=NULL,help_note=NULL,help_reply=NULL WHERE carrier=$1",
            [carrier],
          );
      }
    } else if (["key", "disconnect", "block", "allow"].includes(action)) {
      if (action === "key") token = randomBytes(32).toString("hex");
      if (action !== "key" || source.token_hash)
        await close(
          owner ? "Показ остановлен владельцем" : "Источник отключён",
        );
      await c.query(
        "UPDATE fleet_sources SET token_hash=$2,blocked=$3,changed_at=now() WHERE carrier=$1",
        [
          carrier,
          token ? createHash("sha256").update(token).digest("hex") : null,
          action === "block",
        ],
      );
      await c.query(
        "UPDATE fleet_devices SET last_fix=NULL,view_started=NULL,view_until=NULL,view_lat=NULL,view_lon=NULL WHERE carrier=$1",
        [carrier],
      );
    } else if (action === "view" || action === "hide") {
      if (!uuid(vehicle)) fail("Выберите машину");
      if (
        action === "view" &&
        (!source.token_hash ||
          b.authorized !== true ||
          ![1, 4, 8].includes(b.hours))
      )
        fail("Нужны ключ, срок и разрешение на просмотр");
      const result = await c.query(
        action === "view"
          ? "UPDATE fleet_devices SET view_started=now(),view_until=now()+$3::int*interval '1 hour',view_lat=NULL,view_lon=NULL WHERE carrier=$1 AND vehicle=$2 AND external_id=$4"
          : "UPDATE fleet_devices SET view_started=NULL,view_until=NULL,view_lat=NULL,view_lon=NULL WHERE carrier=$1 AND vehicle=$2",
        action === "view"
          ? [carrier, vehicle, b.hours, b.external]
          : [carrier, vehicle],
      );
      if (!result.rowCount)
        fail("Проверьте привязку датчика и обновите страницу");
    } else if (action === "bind") {
      if (!uuid(vehicle) || typeof b.external !== "string")
        fail("Проверьте машину и ID");
      const ext = b.external.trim();
      if (ext.length > 120 || /[\x00-\x1f]/.test(ext))
        fail("Неверный ID датчика");
      const v = await c.query(
        "SELECT id FROM carrier_vehicles WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [vehicle, carrier],
      );
      if (!v.rowCount) fail("Машина не найдена");
      if (
        (
          await c.query(
            "SELECT id FROM fleet_runs WHERE vehicle=$1 AND ended IS NULL",
            [vehicle],
          )
        ).rowCount
      )
        fail("Сначала завершите активный рейс");
      await c.query(
        "DELETE FROM fleet_devices WHERE vehicle=$1 AND carrier=$2",
        [vehicle, carrier],
      );
      if (ext)
        await c.query(
          "INSERT INTO fleet_devices(vehicle,carrier,external_id) VALUES ($1,$2,$3)",
          [vehicle, carrier, ext],
        );
      await c.query(
        "UPDATE fleet_registration SET status='new',revision=revision+1,requested=now() WHERE vehicle=$1",
        [vehicle],
      );
    } else if (action === "start") {
      if (!Number.isInteger(order) || !uuid(vehicle) || b.authorized !== true)
        fail("Подтвердите разрешение на показ рейса");
      const o = (
        await c.query(
          `SELECT * FROM carrier_orders o WHERE id=$1 AND carrier_user_id=$2 AND ${active} FOR UPDATE`,
          [order, carrier],
        )
      ).rows[0];
      if (!o || !o.customer_user_id)
        fail("Нужен подтверждённый заказ с зарегистрированным заказчиком");
      const planned = Date.parse(
        o.trip_date + "T" + o.trip_time.slice(0, 5) + ":00+03:00",
      );
      if (
        !Number.isFinite(planned) ||
        planned - Date.now() > 366 * 86400000 ||
        Date.now() - planned > 86400000
      )
        fail(
          "Назначение доступно за год до подачи и в течение суток после неё по Москве.",
        );
      const v = (
        await c.query(
          "SELECT * FROM carrier_vehicles WHERE id=$1 AND user_id=$2 FOR UPDATE",
          [vehicle, carrier],
        )
      ).rows[0];
      if (!v) fail("Машина не найдена");
      if (
        !Number.isInteger(b.hours) ||
        b.hours < 1 ||
        b.hours > 24 ||
        typeof b.pickup !== "string" ||
        !b.pickup.trim() ||
        b.pickup.length > 150
      )
        fail("Укажите место встречи и срок показа");
      const plate =
        typeof b.plate === "string"
          ? b.plate.toUpperCase().replace(/[\s-]/g, "")
          : "";
      if (plate && !/^[А-ЯA-Z0-9]{5,12}$/.test(plate))
        fail("Проверьте госномер");
      if (run) {
        if (
          !Number.isInteger(run) ||
          !(
            await c.query(
              "SELECT id FROM fleet_runs WHERE id=$1 AND order_id=$2 AND carrier=$3 AND ended IS NULL",
              [run, order, carrier],
            )
          ).rowCount
        )
          fail("Назначение изменилось. Обновите список");
        await close("Автобус заменён", run);
      }
      const startAt = new Date(Math.max(Date.now(), planned - 3600000));
      const endAt = new Date(Math.max(Date.now(), planned) + b.hours * 3600000);
      if (
        (
          await c.query(
            "SELECT 1 FROM fleet_runs WHERE vehicle=$1 AND ended IS NULL AND started<$3 AND expires>$2",
            [vehicle, startAt, endAt],
          )
        ).rowCount
      )
        fail("На это время автобус уже назначен. Выберите другой.");
      await c.query(
        `INSERT INTO fleet_runs(carrier,vehicle,model,order_id,expires,pickup,dispatch,plate,started) VALUES ($1,$2,$3,$4,$5,$6,$7,coalesce($8,(SELECT nullif(plate,'') FROM fleet_registration WHERE vehicle=$2)),$9)`,
        [
          carrier,
          vehicle,
          v.model,
          order,
          endAt,
          b.pickup.trim(),
          b.dispatch === true,
          plate || null,
          startAt,
        ],
      );
    } else if (
      action === "dispatch" &&
      Number.isInteger(run) &&
      typeof b.enabled === "boolean"
    ) {
      if (
        !(
          await c.query(
            "UPDATE fleet_runs SET dispatch=$3 WHERE id=$1 AND carrier=$2 AND ended IS NULL",
            [run, carrier, b.enabled],
          )
        ).rowCount
      )
        fail("Рейс завершён");
    } else if (action === "stop" && Number.isInteger(run)) {
      await close(owner ? "Остановлено владельцем" : "Показ завершён", run);
    } else if (action === "stage" && Number.isInteger(run)) {
      if (
        ![
          "Подача",
          "На месте",
          "Посадка открыта",
          "В пути",
          "Задержка",
        ].includes(b.stage) ||
        !Number.isInteger(b.minutes) ||
        b.minutes < 0 ||
        b.minutes > 720
      )
        fail("Проверьте статус и время подачи");
      const res = await c.query(
        `UPDATE fleet_runs SET stage=$3, eta=CASE WHEN $4::int>0 THEN now()+$4::int*interval '1 minute' END,
 events=events||jsonb_build_array(jsonb_build_object('at',now(),'stage',$3::text,'minutes',$4::int))
 WHERE id=$1 AND carrier=$2 AND ended IS NULL AND expires>now() AND jsonb_array_length(events)<250`,
        [run, carrier, b.stage, b.minutes],
      );
      if (!res.rowCount) fail("Рейс недоступен или журнал заполнен");
    } else fail("Неизвестное действие");
    await c.query("COMMIT");
    return json({ ok: true, token });
  } catch (e) {
    await c.query("ROLLBACK");
    if (e instanceof Refused) return error(e.message, 409);
    if ((e as { code?: string }).code === "23505")
      return error("Этот датчик, автобус или заказ уже назначен", 409);
    return error("Не удалось сохранить изменения", 500);
  } finally {
    c.release();
  }
}

// Run with node --env-file=.env.local scripts/test-fleet.mjs on the isolated local copy.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
const base = "http://127.0.0.1:3100";
assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
assert.equal(process.env.APP_URL, "http://localhost:3100");
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const tag = randomUUID();
let checks = 0;
async function request(path, cookie = "", body, expected = 200, token) {
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      cookie,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(
    res.status,
    expected,
    path + " " + (body?.action || "") + " returned " + res.status,
  );
  checks++;
  const json = res.headers.get("content-type")?.includes("json")
    ? await res.json()
    : {};
  return { ...json, cookie: res.headers.get("set-cookie")?.split(";")[0] };
}
const fleet = "/api/fleet?role=";
const account = async (role, i) =>
  request(
    "/api/auth/register",
    "",
    {
      role,
      name: "ТП Проверка",
      email: tag + i + "@example.test",
      password: randomUUID(),
      pdConsent: true,
      policyConsent: true,
    },
    201,
  );
const ids = [];
try {
  const admin = (
    await request("/api/owner/session", "", {
      login: process.env.PLATFORM_ADMIN_LOGIN,
      password: process.env.PLATFORM_ADMIN_KEY,
    })
  ).cookie;
  const p = await account("carrier", 1),
    other = await account("carrier", 2),
    u = await account("customer", 3),
    foreign = await account("customer", 4);
  const carrier = (await request("/api/auth/me", p.cookie)).user.id;
  const customer = (await request("/api/auth/me", u.cookie)).user.id;
  const vehicles = (
    await db.query(
      "insert into carrier_vehicles(user_id,model,seats,year,price_per_day) values ($1,'Тест А',40,2024,5000),($1,'Тест Б',38,2025,6000) returning id",
      [carrier],
    )
  ).rows;
  const [v, v2] = vehicles.map((x) => x.id);
  for (let i = 0; i < 2; i++)
    ids.push(
      (
        await db.query(
          `insert into carrier_orders(carrier_user_id,carrier_id,carrier_name,customer_user_id,origin,destination,trip_date,trip_time,passengers,contact_name,phone,status) values ($1,0,'Тест',$2,'А','Б',to_char(now() at time zone 'Europe/Moscow','YYYY-MM-DD'),to_char(now() at time zone 'Europe/Moscow','HH24:MI'),12,'Тест','0','approved') returning id`,
          [carrier, customer],
        )
      ).rows[0].id,
    );
  const order = ids[0],
    car = (b, status) => request(fleet + "carrier", p.cookie, b, status),
    customerRead = (cookie = u.cookie) =>
      request(fleet + "customer&order=" + order, cookie);
  const owner = (b) => request(fleet + "owner", admin, b);
  await request(fleet + "carrier", "", null, 403);
  await request(fleet + "owner", u.cookie, null, 403);
  await request(fleet + "carrier", u.cookie, { action: "key" }, 403);
  const setup = (provider, status) =>
    car({ action: "setup", provider }, status);
  const queue = async () =>
    (await owner()).registrations.find((r) => r.vehicle === v);
  assert.equal((await queue()).status, "new");
  assert.ok(!("registrations" in (await customerRead())));
  assert.ok(
    !(await request(fleet + "carrier", other.cookie)).registrations.some(
      (r) => r.vehicle === v,
    ),
  );
  const info = {
    action: "vehicleInfo",
    vehicle: v,
    plate: "К123АА77",
    note: "Датчик test-A",
    revision: 0,
  };
  await request(fleet + "carrier", other.cookie, info, 409);
  await car(info);
  await owner({
    action: "askVehicle",
    vehicle: v,
    carrier,
    note: "Проверьте",
    revision: 1,
  });
  assert.equal((await queue()).status, "waiting");
  const registration = {
    action: "registerVehicle",
    vehicle: v,
    carrier,
    external: "test-A",
    revision: 2,
  };
  await car(registration, 403);
  await owner(registration);
  assert.equal((await queue()).status, "ready");
  await request(fleet + "owner", admin, registration, 409);
  await setup("unsupported", 409);
  for (const id of [
    "traccar",
    "wialon",
    "gsoft",
    "omni",
    "scout",
    "other",
    "json",
    "gsystem",
  ]) {
    await setup(id);
    assert.equal((await car()).sources[0].provider, id);
  }
  const help = {
    action: "help",
    provider: "gsystem",
    note: "Какой формат передачи нужен?",
  };
  await car({ ...help, note: "Bearer " + "a".repeat(64) }, 409);
  await car(help);
  await car(help, 409);
  const ticket = (await owner()).sources.find((x) => x.carrier === carrier);
  assert.equal(ticket.help_note, help.note);
  assert.ok(
    !(await request(fleet + "carrier", other.cookie)).sources.some(
      (s) => s.carrier === carrier,
    ),
  );
  const reply = {
    action: "reply",
    provider: "gsystem",
    carrier,
    at: ticket.help_at,
    note: "Уточните поддержку JSON.",
  };
  await car(reply, 403);
  await owner(reply);
  assert.equal((await car()).sources[0].help_reply, reply.note);
  await car({ action: "withdraw", provider: "gsystem", at: ticket.help_at });
  assert.equal((await car()).sources[0].help_at, null);
  await setup("json");
  const token = (await car({ action: "key" })).token;
  await setup("scout", 409);
  assert.equal((await car()).sources[0].provider, "json");
  const bind = { action: "bind", vehicle: v, external: "test-A" };
  await request(fleet + "carrier", other.cookie, bind, 409);
  await car(bind);
  await car({ ...bind, vehicle: v2 }, 409);
  await car({ ...bind, vehicle: v2, external: "test-B" });
  const profile = {
    action: "profile",
    companyName: "Тестовый парк",
    inn: "0000000000",
    phone: "0000000000",
    licenseNumber: "TEST-123",
    pdConsent: true,
    policyConsent: true,
    publicationConsent: true,
    cities: [
      "Большие Вязёмы",
      "большие вяземы",
      "Усть-Катав",
      "Красный Яр",
      "СПб",
    ],
  };
  await request("/api/carrier/onboarding", p.cookie, profile);
  const saved = (await request("/api/carrier/onboarding", p.cookie)).profile
    .cities;
  assert.deepEqual(saved, [
    "Большие Вязёмы",
    "Усть-Катав",
    "Красный Яр",
    "Санкт-Петербург",
  ]);
  const view = {
    action: "view",
    vehicle: v,
    external: "test-A",
    hours: 1,
    authorized: true,
  };
  await request(fleet + "carrier", other.cookie, view, 409);
  await car({ ...view, authorized: false }, 409);
  await car(view);
  const sendPrivate = () =>
    request(
      "/api/fleet/positions",
      "",
      {
        deviceId: "test-A",
        latitude: 55.76,
        longitude: 37.62,
        fixTime: new Date().toISOString(),
      },
      204,
      token,
    );
  const privateVehicle = async () =>
    (await car()).vehicles.find((item) => item.id === v);
  assert.equal((await privateVehicle()).view_lat, null);
  await sendPrivate();
  assert.equal((await privateVehicle()).view_lat, 55.76);
  assert.equal((await customerRead()).runs.length, 0);
  assert.ok(!("vehicles" in (await owner())));
  assert.equal(
    (await request(fleet + "carrier", other.cookie)).vehicles.length,
    0,
  );
  await car({ action: "hide", vehicle: v });
  await sendPrivate();
  assert.equal((await privateVehicle()).view_lat, null);
  await car(view);
  await db.query(
    "update fleet_devices set view_until=now()-interval '1 minute' where vehicle=$1",
    [v],
  );
  assert.equal((await privateVehicle()).view_lat, null);
  await car({ action: "parkView", enabled: true }, 409);
  await car({ action: "parkView", enabled: true, authorized: true });
  await sendPrivate();
  assert.equal((await privateVehicle()).view_lat, 55.76);
  assert.equal((await car()).vehicles.filter((x) => x.view_until).length, 2);
  await car({ action: "parkView", enabled: false });
  assert.equal((await privateVehicle()).view_lat, null);
  const start = {
    action: "start",
    order,
    vehicle: v,
    authorized: true,
    plate: "а123вс178",
    pickup: "Выход 3",
    hours: 1,
  };
  await car({ ...start, authorized: false }, 409);
  await car(start);
  const run = (await car()).runs[0].id;
  await car({ ...start, order: ids[1] }, 409);
  await car(bind, 409);
  const post = (b, status = 204, key = token) =>
    request("/api/fleet/positions", "", b, status, key);
  const point = (id = "test-A") => ({
    deviceId: id,
    latitude: 55.75,
    longitude: 37.61,
    fixTime: new Date().toISOString(),
  });
  await post(point(), 401, "bad");
  await post({ ...point(), latitude: 99 }, 422);
  await post({
    ...point(),
    fixTime: new Date(Date.now() - 180000).toISOString(),
  });
  assert.equal((await customerRead()).runs[0].lat, null);
  await post({
    device: { uniqueId: "test-A" },
    position: { ...point(), deviceId: 42, valid: true },
  });
  assert.equal((await customerRead()).runs[0].lat, 55.75);
  assert.equal((await customerRead(foreign.cookie)).runs.length, 0);
  assert.equal((await request(fleet + "carrier", other.cookie)).runs.length, 0);
  assert.ok(
    !(await owner()).runs.some(
      (x) => "lat" in x || "lon" in x || "pickup" in x,
    ),
  );
  const dispatched = async () =>
    (await owner()).runs.find((x) => x.id === run).position;
  assert.equal(await dispatched(), null);
  assert.equal((await customerRead()).runs[0].plate, "А123ВС178");
  await car({ action: "dispatch", run, enabled: true });
  assert.equal((await dispatched()).lat, 55.75);
  await car({ action: "dispatch", run, enabled: false });
  assert.equal(await dispatched(), null);
  await car({ action: "stage", run, stage: "Задержка", minutes: 12 });
  assert.equal((await customerRead()).runs[0].stage, "Задержка");
  await car({ ...start, vehicle: v2, plate: "К746ВВ77" });
  await post(point("test-B"));
  const grouped = (await customerRead()).runs.filter((r) => !r.ended);
  assert.equal(grouped.length, 2);
  assert.ok(grouped.every((r) => r.lat === 55.75));
  assert.equal((await customerRead(foreign.cookie)).runs.length, 0);
  await car({ action: "stop", run: grouped.find((r) => r.vehicle === v2).id });
  await car({ ...start, run, vehicle: v2 });
  await post(point());
  assert.equal((await customerRead()).runs[0].lat, null);
  await post(point("test-B"));
  assert.equal((await customerRead()).runs[0].lat, 55.75);
  await owner({ action: "block", carrier });
  await post(point(), 401);
  await car({ action: "key" }, 409);
  assert.ok((await customerRead()).runs.every((x) => !x.lat && x.ended));
  await owner({ action: "allow", carrier });
  await post(point(), 401);
  await car(start);
  await db.query("update carrier_orders set status='cancelled' where id=$1", [
    order,
  ]);
  assert.ok((await customerRead()).runs.every((x) => x.ended));
  await car({ ...start, order: ids[1] });
  await db.query(
    "update fleet_runs set expires=now()-interval '1 minute' where order_id=$1",
    [ids[1]],
  );
  assert.ok((await car()).runs.every((x) => x.ended));
  const api = "/api/operations",
    board = "/api/carrier/tenders";
  const card = -Math.floor(Math.random() * 9999999 + 10);
  await db.query(
    "insert into carrier_profiles(user_id,company_name,inn,license_number,phone,status) values ($1,'Тест','0','0','0','approved') on conflict(user_id) do update set status='approved'",
    [carrier],
  );
  await db.query("insert into catalog_entries(id,data) values ($1,$2)", [
    card,
    { ownerUserId: carrier, name: "Тест", id: card },
  ]);
  const route = "/api/returns";
  const departure =
    new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10) + "T18:30";
  const listing = {
    action: "post",
    vehicle: v,
    origin: "Санкт-Петербург",
    destination: "Москва",
    departure,
    publicationConsent: true,
    price: 32000,
  };
  await request(route, other.cookie, listing, 409);
  const radar = "/api/radar";
  const watch = {
    action: "watch",
    origin: "СПб",
    destination: "МСК",
    date: departure.slice(0, 10),
    start: "17:00",
    end: "19:00",
    passengers: 21,
    budget: 35000,
    publicationConsent: true,
  };
  await request(radar, p.cookie, watch, 403);
  await request(radar + "?owner=1", u.cookie, undefined, 403);
  await request(radar, u.cookie, { ...watch, start: "21:30" }, 400);
  await request(radar, u.cookie, watch, 201);
  await request(radar, u.cookie, watch, 409);
  await request(
    radar,
    foreign.cookie,
    { ...watch, passengers: 39, start: "18:30", end: "20:00", budget: 30000 },
    201,
  );
  const wid = (await request(radar, u.cookie)).watches[0].id;
  await request(radar, foreign.cookie, { action: "remove", id: wid }, 404);
  const peak = async (q, c) =>
    (await request(radar + q, c)).routes.find(
      (r) => r.day === watch.date && r.origin === listing.origin,
    );
  const stats = await peak("?owner=1", admin);
  assert.deepEqual([stats.best, stats.start, stats.end], [2, 1110, 1140]);
  assert.equal((await peak("?vehicle=" + v2, p.cookie)).best, 1);
  const popular = await peak("?vehicle=" + v, p.cookie);
  assert.equal(popular.best, 2);
  assert.ok(
    !("budget" in popular || "customer" in popular || "email" in popular),
  );
  await request(radar + "?vehicle=" + v, other.cookie, undefined, 403);
  const ride = await request(
    route,
    p.cookie,
    { ...listing, price: 38000 },
    201,
  );
  const reduce = { action: "reduce", id: ride.id, price: 32000 };
  await request(route, other.cookie, reduce, 409);
  await request(route, p.cookie, reduce);
  await request(route, p.cookie, { ...reduce, price: 35000 }, 409);
  assert.equal(
    (await request(radar, u.cookie)).watches[0].rides[0].id,
    ride.id,
  );
  const second = (await request(radar, foreign.cookie)).watches[0];
  assert.equal(second.rides.length, 0);
  await request(radar, foreign.cookie, { action: "remove", id: second.id });
  const mine = await request(route + "?mine=1", p.cookie);
  assert.ok(mine.rows.find((r) => r.id === ride.id)?.visible);
  assert.ok(
    !(await request(route + "?mine=1", other.cookie)).rows.some(
      (r) => r.id === ride.id,
    ),
  );
  assert.ok(
    (
      await request(
        route +
          "?from=" +
          encodeURIComponent("СПб") +
          "&to=" +
          encodeURIComponent("МСК"),
      )
    ).rows.some((r) => r.id === ride.id),
  );
  const publicRide = async () =>
    (await request(route)).rows.find((r) => r.id === ride.id);
  assert.equal((await publicRide()).price, 32000);
  assert.ok(!("vehicle" in (await publicRide())));
  const ask = {
    watch: wid,
    action: "request",
    id: ride.id,
    price: 32000,
    passengers: 21,
    name: "Тест",
    phone: "0",
    pdConsent: true,
    policyConsent: true,
    publicationConsent: true,
  };
  await request(route, u.cookie, { ...ask, passengers: 45 }, 409);
  await request(route, u.cookie, { ...ask, watch: second.id }, 409);
  assert.ok(await publicRide());
  const booked = await request(route, u.cookie, ask, 201);
  ids.push(booked.order);
  assert.equal((await request(radar, u.cookie)).watches.length, 0);
  assert.equal(await publicRide(), undefined);
  await request(route, foreign.cookie, ask, 409);
  await db.query("UPDATE carrier_orders SET status='approved' WHERE id=$1", [
    booked.order,
  ]);
  assert.equal(
    (await car()).orders.find((r) => r.id === booked.order).suggested,
    v,
  );
  await car({ ...start, order: booked.order });
  const later = (await car({ action: "key" })).token;
  await post(point(), 204, later);
  const scheduled = await request(
    fleet + "customer&order=" + booked.order,
    u.cookie,
  );
  assert.ok(Date.parse(scheduled.runs[0].started) > Date.now());
  assert.equal(scheduled.runs[0].lat, null);
  const allMine = fleet + "customer&scope=mine";
  assert.ok(
    (await request(allMine, u.cookie)).runs.some(
      (r) => r.order_id === booked.order,
    ),
  );
  assert.equal((await request(allMine, foreign.cookie)).runs.length, 0);
  assert.ok(
    (await request(allMine, u.cookie)).runs.every((r) => r.lat === null),
  );
  const dx = "/api/dispatch";
  await request(dx, "", undefined, 403);
  await request(dx + "?owner=1", p.cookie, undefined, 403);
  const queryNearby = { action: "near", lat: 55.75, lon: 37.61, seats: 30 };
  const coord = { action: "pin", id: booked.order, lat: 55.75, lon: 37.61 };
  await request(dx, foreign.cookie, coord, 409);
  await request(dx, u.cookie, coord);
  assert.ok(
    (await request(dx, u.cookie)).jobs.find((x) => x.id === booked.order)
      .planned,
  );
  const tnext = (
    await db.query(
      "insert into route_tenders(customer_user_id,origin,destination,trip_date,trip_time,passengers,contact_name,phone) select $1,'Москва','СПб',to_char((expires+interval '2 hours') at time zone 'Europe/Moscow','YYYY-MM-DD'),to_char((expires+interval '2 hours') at time zone 'Europe/Moscow','HH24:MI'),20,'X','0' from fleet_runs where order_id=$2 returning id",
      [customer, booked.order],
    )
  ).rows[0].id;
  assert.ok(
    (await request(dx, p.cookie)).chains.some(
      (x) => x.next === tnext && x.back && x.gap === 120,
    ),
  );
  await db.query("delete from route_tenders where id=$1", [tnext]);
  await car(view);
  await post(point(), 204, later);
  const share = { action: "share", vehicle: v, enabled: true };
  await request(dx, other.cookie, share, 409);
  await request(dx, p.cookie, share);
  const found = (await request(dx, u.cookie, queryNearby)).found.find(
    (x) => x.model === "Тест А",
  );
  assert.ok(
    found && !("lat" in found) && !("lon" in found) && !("email" in found),
  );
  await request(dx, p.cookie, { ...share, enabled: false });
  assert.ok(
    !(await request(dx, u.cookie, queryNearby)).found.some(
      (x) => x.model === "Тест А",
    ),
  );
  await db.query("update dispatch_arrivals set planned=now() where job=$1", [
    booked.order,
  ]);
  await db.query(
    "update fleet_runs set started=now()-interval '1 minute' where order_id=$1",
    [booked.order],
  );
  await post(point(), 204, later);
  assert.ok(
    (await request(dx, u.cookie)).jobs.find((x) => x.id === booked.order)
      .arrived,
  );
  await db.query("update carrier_orders set status='completed' where id=$1", [
    booked.order,
  ]);
  assert.equal((await request(dx, p.cookie)).stats[0].percent, 100);

  await db.query("UPDATE carrier_orders SET status='cancelled' WHERE id=$1", [
    booked.order,
  ]);
  assert.ok(await publicRide());
  await request(route, other.cookie, { action: "close", id: ride.id }, 409);
  await request(route, p.cookie, { action: "close", id: ride.id });
  assert.equal(await publicRide(), undefined);
  const invite = {
    action: "invite",
    invited: [card],
    organization: "Тест",
    origin: "Тестгород",
    destination: "Тестово",
    contactName: "Тест",
    phone: "0",
    date: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
    time: "15:00",
    passengers: 18,
    pdConsent: true,
    policyConsent: true,
    publicationConsent: true,
  };
  await request(api, u.cookie, { ...invite, invited: [] }, 400);
  await request(api, p.cookie, invite, 403);
  const { id } = await request(api, u.cookie, invite, 201);
  const row = (await request(board, p.cookie)).tenders.find((t) => t.id === id);
  assert.ok(row.privateTender && !row.invited);
  assert.ok(
    !(await request(board, other.cookie)).tenders.some((t) => t.id === id),
  );
  const offer = {
    tenderId: id,
    price: 40000,
    vehicleProposed: "Тест 1",
    comment: "Цена",
  };
  await request(board, other.cookie, offer, 409);
  await request(board, p.cookie, offer);
  const win = (await request(api, u.cookie)).bids.find((x) => x.id === id)
    .offers[0];
  const award = {
    action: "award",
    id,
    offer: win.id,
    price: win.price,
    vehicle: win.vehicle,
    comment: win.comment,
  };
  await request(api, foreign.cookie, award, 409);
  await request(api, u.cookie, { ...award, price: 20000 }, 409);
  const result = await request(api, u.cookie, award);
  ids.push(result.order);
  await request(api, u.cookie, award, 409);
  await request(board, p.cookie, offer, 409);
  const file = (
    await db.query(
      "insert into order_attachments(order_id,uploader_role,file_name,mime_type,size_bytes,data) values($1,'carrier','tp.pdf','application/pdf',1,'x') returning id",
      [result.order],
    )
  ).rows[0].id;
  const review = { action: "review", id: file, decision: "approved" };
  await request(api, p.cookie, review, 409);
  await request(api, foreign.cookie, review, 409);
  await request(api, u.cookie, review);
  await request(api, u.cookie, review, 409);
  const doc = api + "?mode=docs&order=" + result.order;
  assert.equal((await request(doc, p.cookie)).rows[0].decision, "approved");
  assert.equal((await request(doc, foreign.cookie)).rows.length, 0);
  const priceUrl = api + "?mode=prices";
  const extra = (await request("/api/auth/me", other.cookie)).user.id;
  await db.query(
    "insert into carrier_profiles(user_id,company_name,inn,license_number,phone,status) values ($1,'Партнёр','1','1','1','approved') on conflict(user_id) do update set status='approved'",
    [extra],
  );
  await db.query("insert into catalog_entries(id,data) values($1,$2)", [
    card - 10000000,
    { ownerUserId: extra, name: "Партнёр", id: card - 10000000 },
  ]);
  {
    const bus = (
      await db.query(
        "insert into carrier_vehicles(user_id,model,seats,year,price_per_day) values($1,'Запасной',55,2025,1000) returning id",
        [extra],
      )
    ).rows[0].id;
    const job = (
      await db.query(
        "insert into carrier_orders(carrier_user_id,carrier_id,carrier_name,customer_user_id,origin,destination,trip_date,trip_time,passengers,contact_name,phone,status) values($1,0,'Тест',$2,'Москва, дом 7','Тверь','2030-01-01','10:00',17,'X','0','approved') returning id",
        [carrier, customer],
      )
    ).rows[0].id;
    ids.push(job);
    const call = {
      action: "call",
      urgent: true,
      id: job,
      lat: 55.7,
      lon: 37.6,
      consent: true,
    };
    await request(dx, other.cookie, call, 409);
    await request(dx, p.cookie, call);
    const help = (await request(dx, p.cookie)).calls.find((x) => x.job === job);
    assert.ok(
      (await request(dx + "?owner=1", admin)).calls.some(
        (x) => x.id === help.id,
      ),
    );
    const incoming = (await request(dx, other.cookie)).calls.find(
      (x) => x.id === help.id,
    );
    assert.equal(incoming.origin, "Москва");
    assert.ok(!incoming.job && !incoming.phone);
    const bid = { action: "bid", id: help.id, vehicle: bus, price: 23000 };
    await request(dx, other.cookie, { ...bid, vehicle: v }, 409);
    await request(dx, other.cookie, bid);
    const withdrawn = (await request(dx, p.cookie)).calls.find(
      (x) => x.id === help.id,
    ).offers[0].id;
    await request(dx, other.cookie, {
      action: "withdraw",
      id: help.id,
      bid: withdrawn,
    });
    assert.equal(
      (await request(dx, p.cookie)).calls.find((x) => x.id === help.id).offers
        .length,
      0,
    );
    await request(dx, other.cookie, bid);
    const choose = {
      action: "choose",
      id: help.id,
      bid: (await request(dx, p.cookie)).calls.find((x) => x.id === help.id)
        .offers[0].id,
    };
    await request(dx, p.cookie, choose);
    assert.ok(
      !(await request(dx, foreign.cookie)).calls.some((x) => x.id === help.id),
    );
    assert.ok(
      (await request(dx, u.cookie)).calls.some((x) => x.id === help.id),
    );
    const accept = { ...choose, action: "accept", price: 23000, consent: true };
    await request(dx, foreign.cookie, accept, 403);
    await request(dx, u.cookie, { ...accept, price: 1 }, 403);
    await db.query(
      "UPDATE carrier_orders SET customer_reported_paid_at=now() WHERE id=$1",
      [job],
    );
    await request(dx, u.cookie, accept, 409);
    await db.query(
      "UPDATE carrier_orders SET customer_reported_paid_at=NULL WHERE id=$1",
      [job],
    );
    const switched = await request(dx, u.cookie, accept);
    ids.push(switched.order);
    assert.equal(
      (await db.query("select status from carrier_orders where id=$1", [job]))
        .rows[0].status,
      "cancelled",
    );
    assert.equal(
      (
        await db.query(
          "select carrier_user_id from carrier_orders where id=$1",
          [switched.order],
        )
      ).rows[0].carrier_user_id,
      extra,
    );
    await request(dx, u.cookie, accept, 409);
    await request(dx, other.cookie, {
      ...call,
      id: switched.order,
      urgent: false,
    });
    const pass = (await request(dx, other.cookie)).calls.find(
      (x) => x.job === switched.order,
    );
    await request(dx, other.cookie, { action: "cancel", id: pass.id });
  }
  const extraAccount = await account("carrier", 5);
  const third = (await request("/api/auth/me", extraAccount.cookie)).user.id;
  for (let i = 0; i < 3; i++) {
    const tid = (
      await db.query(
        "insert into route_tenders(customer_user_id,origin,destination,trip_date,passengers,contact_name,phone) values($1,'Тестгород','Тестово','2030-01-02',18,'X','0') returning id",
        [customer],
      )
    ).rows[0].id;
    for (const uid of [carrier, extra, third])
      await db.query(
        "insert into tender_offers(tender_id,carrier_user_id,carrier_name,vehicle_proposed,price) values($1,$2,'X','Y',$3)",
        [tid, uid, (i + 1) * 1000],
      );
  }
  const sample = (await request(priceUrl, admin)).rows.find(
    (r) => r.a === "тестгород",
  );
  assert.equal(sample.n, 9);
  assert.equal(sample.median, 2000);
  console.log(
    "OK",
    checks,
    "requests: dispatch, fleet registration, private map, multiple buses, radar, returns, tenders, documents, pricing and privacy",
  );
} finally {
  const fixture = "SELECT id FROM users WHERE email=$1";
  await db.query(
    "delete from route_tenders where customer_user_id in (" + fixture + ")",
    [tag + "3@example.test"],
  );
  await db.query(
    "delete from catalog_entries where data->>'ownerUserId' in (SELECT id::text FROM users WHERE email in ($1,$2))",
    [tag + "1@example.test", tag + "2@example.test"],
  );
  await db.query("delete from carrier_orders where id=any($1::int[])", [ids]);
  await db.query("delete from user_consents where email=any($1::text[])", [
    [1, 2, 3, 4, 5].map((i) => tag + i + "@example.test"),
  ]);
  await db.query("delete from users where email=any($1::text[])", [
    [1, 2, 3, 4, 5].map((i) => tag + i + "@example.test"),
  ]);
  await db.end();
}

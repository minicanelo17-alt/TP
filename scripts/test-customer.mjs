// Run with node --env-file=.env.local scripts/test-customer.mjs on the isolated local copy.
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

  await db.query(
    "insert into carrier_profiles(user_id,company_name,inn,license_number,phone,status) values ($1,'Авто Экспресс','1','1','1','approved')",
    [carrier],
  );
  const card = Math.floor(5e8 + Math.random() * 1e8);
  await db.query("insert into catalog_entries(id,data) values ($1,$2)", [
    card,
    { ownerUserId: carrier, name: "Авто Экспресс" },
  ]);
  await db.query(
    "insert into carrier_vehicles(user_id,model,seats,year,price_per_day) values ($1,'Yutong 6122',49,2024,5000)",
    [carrier],
  );
  const desk = "/api/customer";
  await request(desk, p.cookie, null, 403);
  await request(desk, "", null, 403);
  await request(desk, u.cookie, {
    action: "profile",
    name: "Алексей",
    phone: "+79100000000",
    company: "Тест",
    inn: "1234567890",
  });
  await request(desk, u.cookie, { action: "favorite", id: card, saved: true });
  assert.ok((await request(desk, u.cookie)).saved.includes(card));
  assert.ok(!(await request(desk, foreign.cookie)).saved.includes(card));
  const details = {
    origin: "Москва",
    destination: "Санкт-Петербург",
    date: new Date(Date.now() + 86400000 * 10).toISOString().slice(0, 10),
    time: "16:30",
    passengers: 28,
    organization: "Тест",
    contactName: "Тестовый заказчик",
    phone: "+79100000000",
    carrierId: card,
    fromDesk: true,
    pdConsent: true,
    publicationConsent: true,
    policyConsent: true,
  };
  const first = (await request("/api/orders", u.cookie, details, 201)).id;
  ids.push(first);
  await db.query(
    "update carrier_orders set status='approved', amount=39000 where id=$1",
    [first],
  );
  const msg = (
    await db.query(
      "insert into carrier_order_messages(order_id,sender_role,sender_name,body,offer_amount) values($1,'carrier','Парк','Заявка подтверждена',39000) returning id",
      [first],
    )
  ).rows[0].id;
  const second = (
    await request(
      "/api/orders",
      u.cookie,
      { ...details, origin: "Москва", destination: "Тверь" },
      201,
    )
  ).id;
  ids.push(second);
  await db.query(
    "update carrier_orders set status='completed',amount=13000,completed_at=now() where id=$1",
    [second],
  );
  assert.equal((await request(desk, foreign.cookie)).orders.length, 0);
  assert.equal(
    (await request("/api/orders?id=" + first, foreign.cookie)).orders.length,
    0,
  );
  await request(
    desk,
    foreign.cookie,
    { action: "seen", id: first, message: msg },
    404,
  );
  const tender = (await request("/api/tenders", u.cookie, details, 201)).id;
  const proposal = (
    await db.query(
      "insert into tender_offers(tender_id,carrier_user_id,carrier_name,vehicle_proposed,price,comment) values($1,$2,'Авто Экспресс','Yutong 6122',37000,'Готовы к рейсу') returning id",
      [tender, carrier],
    )
  ).rows[0].id;
  const award = {
    action: "award",
    id: tender,
    offer: proposal,
    price: 37000,
    comment: "Готовы к рейсу",
    vehicle: "Yutong 6122",
  };
  await request("/api/operations", foreign.cookie, award, 409);

  assert.equal(
    (await request(desk, u.cookie)).orders.find((j) => j.id === first).unread,
    1,
  );
  await request(desk, u.cookie, { action: "seen", id: first, message: msg });
  assert.equal(
    (await request(desk, u.cookie)).orders.find((j) => j.id === first).unread,
    0,
  );
  await request(desk, u.cookie, { action: "favorite", id: card, saved: false });
  assert.equal((await request(desk, u.cookie)).saved.length, 0);
  const accepted = await request("/api/operations", u.cookie, award);
  ids.push(accepted.order);
  await request("/api/operations", u.cookie, award, 409);
  console.log("OK customer desk", checks, "requests");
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

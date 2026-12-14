// Idempotent demo data seed for TransPort.
// Usage: node --env-file=.env scripts/seed-demo.mjs
// Requires the Next.js server to be running (BASE_URL, default http://127.0.0.1:3000).
import "dotenv/config";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const OWNER_LOGIN = process.env.PLATFORM_ADMIN_LOGIN || "owner";
const OWNER_KEY = process.env.PLATFORM_ADMIN_KEY || "tp-preview-owner-key-2026-very-secret";

const jars = new Map();
function cookieFor(name) {
  return jars.get(name) || "";
}
function saveCookie(name, response) {
  const raw = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  const pairs = raw.map((line) => line.split(";")[0]).filter(Boolean);
  if (pairs.length) {
    const previous = cookieFor(name).split("; ").filter(Boolean);
    const map = new Map(previous.map((item) => [item.split("=")[0], item]));
    for (const pair of pairs) map.set(pair.split("=")[0], pair);
    jars.set(name, [...map.values()].join("; "));
  }
}

async function api(path, { method = "GET", body, jar } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(jar ? { cookie: cookieFor(jar) } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (jar) saveCookie(jar, response);
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

const results = [];
const log = (message) => results.push(message);

async function ensureUser(jar, payload) {
  const registered = await api("/api/auth/register", { method: "POST", body: payload, jar });
  if (registered.status === 201) {
    log(`создан аккаунт ${payload.email} (${payload.role})`);
    return registered.data.user;
  }
  const logged = await api("/api/auth/login", {
    method: "POST",
    body: { email: payload.email, password: payload.password },
    jar,
  });
  if (logged.status === 200) {
    log(`аккаунт ${payload.email} уже существует — выполнен вход`);
    return logged.data.user;
  }
  throw new Error(`Не удалось создать/войти ${payload.email}: ${registered.status} ${JSON.stringify(registered.data)}`);
}

async function ensureReview(customerJar, carrierId, ratings, comment) {
  if (!carrierId) return;
  const response = await api("/api/reviews", {
    method: "POST",
    jar: customerJar,
    body: { carrierId, ...ratings, comment },
  });
  if (response.status === 200) log(`отзыв на перевозчика #${carrierId} сохранён`);
  else log(`отзыв на перевозчика #${carrierId}: ${response.status} ${JSON.stringify(response.data)}`);
}

async function main() {
  const health = await api("/api/health");
  if (health.status !== 200) throw new Error("Сервер недоступен: " + JSON.stringify(health.data));

  // Owner session
  const owner = await api("/api/owner/session", {
    method: "POST",
    jar: "owner",
    body: { login: OWNER_LOGIN, password: OWNER_KEY },
  });
  if (owner.status !== 200) throw new Error(`Вход владельца не выполнен: ${owner.status} ${JSON.stringify(owner.data)}`);
  log("вход владельца выполнен");

  // Customers
  const customer = await ensureUser("customer", {
    role: "customer",
    name: "Ирина Соколова",
    email: "customer@trans-port.ru",
    password: "Zakazchik2026!",
    phone: "+7 (495) 120-45-90",
  });
  await ensureUser("customer2", {
    role: "customer",
    name: "Анна Морозова",
    email: "anna@trans-port.ru",
    password: "Zakazchik2026!",
    phone: "+7 (812) 340-11-27",
  });

  // Carrier #1 — published, paid via promo
  const carrier = await ensureUser("carrier", {
    role: "carrier",
    name: "Дмитрий Волков",
    email: "carrier@trans-port.ru",
    password: "Perevozchik2026!",
    companyName: "ООО «ТрансЛайн»",
    inn: "7712345678",
    phone: "+7 (495) 780-22-10",
  });

  await api("/api/carrier/promotion", { method: "POST", jar: "carrier", body: { inn: "7712345678" } });
  await api("/api/carrier/onboarding", {
    method: "POST",
    jar: "carrier",
    body: {
      action: "profile",
      companyName: "ООО «ТрансЛайн»",
      inn: "7712345678",
      ogrn: "1157746123456",
      licenseNumber: "АСС-77-041234",
      phone: "+7 (495) 780-22-10",
      contactName: "Дмитрий Волков",
      contactEmail: "carrier@trans-port.ru",
      website: "https://trans-line.example.ru",
      experienceYears: 11,
      paymentTerms: "Безналичный расчёт, СБП, ЭДО",
      description:
        "ТрансЛайн — заказные перевозки пассажиров по Москве, Подмосковью и ЦФО. Собственный парк туристических автобусов, детские перевозки по ПП РФ № 1527, подача уведомлений в ГИБДД.",
      cities: ["Москва", "Тула", "Калуга", "Санкт-Петербург", "Ярославль"],
      amenities: ["wifi", "conditioner", "wc", "tv", "usb"],
      childrenAllowed: true,
      gaiNotificationSupport: true,
      childrenEquipment: ["child_seat", "booster"],
      corporateShuttle: true,
    },
  });
  await api("/api/carrier/onboarding", {
    method: "POST",
    jar: "carrier",
    body: {
      action: "vehicle",
      kind: "bus",
      model: "Mercedes-Benz Tourismo",
      busClass: "large",
      seats: 49,
      year: 2022,
      pricePerDay: 62000,
      amenities: "wifi, conditioner, wc, tv",
    },
  });
  await api("/api/carrier/onboarding", {
    method: "POST",
    jar: "carrier",
    body: {
      action: "vehicle",
      kind: "minibus",
      model: "Mercedes-Benz Sprinter",
      busClass: "medium",
      seats: 19,
      year: 2023,
      pricePerDay: 28000,
      amenities: "wifi, conditioner",
    },
  });
  await api("/api/carrier/onboarding", { method: "POST", jar: "carrier", body: { action: "submit" } });
  log("анкета и автопарк перевозчика «ТрансЛайн» заполнены");

  // Carrier #2 — pending moderation
  await ensureUser("carrier2", {
    role: "carrier",
    name: "Сергей Лебедев",
    email: "carrier2@trans-port.ru",
    password: "Perevozchik2026!",
    companyName: "ИП Лебедев С. А.",
    inn: "770512345678",
    phone: "+7 (812) 220-77-16",
  });
  await api("/api/carrier/onboarding", {
    method: "POST",
    jar: "carrier2",
    body: {
      action: "profile",
      companyName: "ИП Лебедев С. А.",
      inn: "770512345678",
      licenseNumber: "АСС-78-098765",
      phone: "+7 (812) 220-77-16",
      contactName: "Сергей Лебедев",
      contactEmail: "carrier2@trans-port.ru",
      experienceYears: 6,
      paymentTerms: "СБП, перевод по счёту",
      description: "Междугородние и корпоративные перевозки пассажиров, минивэны и микроавтобусы до 20 мест.",
      cities: ["Санкт-Петербург", "Псков", "Новгород"],
      amenities: ["conditioner", "usb"],
      corporateShuttle: true,
    },
  });
  await api("/api/carrier/onboarding", {
    method: "POST",
    jar: "carrier2",
    body: { action: "vehicle", kind: "minibus", model: "Ford Transit", busClass: "medium", seats: 18, year: 2021, pricePerDay: 19000 },
  });
  await api("/api/carrier/promotion", { method: "POST", jar: "carrier2", body: { inn: "770512345678" } });
  const submitted = await api("/api/carrier/onboarding", { method: "POST", jar: "carrier2", body: { action: "submit" } });
  log(`анкета «ИП Лебедев» отправлена на модерацию: ${submitted.status === 200 ? "ожидает проверки" : JSON.stringify(submitted.data)}`);

  // Owner approves the first carrier (idempotent: approve of approved profile is harmless)
  const applications = await api("/api/owner/applications", { jar: "owner" });
  const target = (applications.data?.applications || []).find((item) => item.email === "carrier@trans-port.ru");
  if (target) {
    const approved = await api("/api/owner/applications", {
      method: "POST",
      jar: "owner",
      body: { userId: target.userId, decision: "approve" },
    });
    log(`модерация «ТрансЛайн»: ${approved.status === 200 ? "одобрен" : JSON.stringify(approved.data)}`);
  }

  // Reviews for demo + published carriers
  const catalog = await api("/api/catalog");
  const carriers = catalog.data?.carriers || [];
  const idByName = (name) => carriers.find((item) => item.name === name)?.id;
  await ensureReview("customer", 1, { cleanliness: 5, driving: 5, politeness: 5, punctuality: 5 },
    "Ездили большой группой на экскурсию в Тулу. Автобус подали за 20 минут до отправления, салон чистый, водитель вежливый. Обязательно обратимся ещё.");
  await ensureReview("customer2", 1, { cleanliness: 4, driving: 5, politeness: 5, punctuality: 4 },
    "Корпоративная поездка в Калугу прошла отлично. Держали связь с диспетчером весь день, всё по расписанию.");
  await ensureReview("customer", 2, { cleanliness: 5, driving: 4, politeness: 4, punctuality: 5 },
    "Микроавтобус для детской группы: привезли бустеры и подсказали по документам ОПГД. Спокойно и аккуратно.");
  await ensureReview("customer2", 3, { cleanliness: 4, driving: 4, politeness: 4, punctuality: 4 },
    "Брали трансфер из аэропорта для делегации. Удобный маршрут, машина в хорошем состоянии.");

  const transLineId = idByName("ООО «ТрансЛайн»");
  await ensureReview("customer", transLineId, { cleanliness: 5, driving: 5, politeness: 5, punctuality: 5 },
    "Первый рейс после публикации: подали новый Tourismo, помогли с погрузкой багажа. Водитель с опытом 20 лет, очень аккуратно.");
  await ensureReview("customer2", transLineId, { cleanliness: 5, driving: 4, politeness: 5, punctuality: 4 },
    "Всё чётко: договор, счёт, уведомление в ГИБДД. Автобус тёплый, Wi-Fi работал всю дорогу.");

  // Demo orders with various real-life statuses
  const existingOrders = await api("/api/carrier/orders", { jar: "carrier" });
  const ordersList = existingOrders.data?.orders || [];
  if (ordersList.length < 3) {
    const carrId = transLineId || 1001;

    // 1. Completed trip
    const o1 = await api("/api/orders", {
      method: "POST",
      jar: "customer",
      body: {
        carrierId: carrId,
        origin: "Санкт-Петербург",
        destination: "Ярославль",
        date: "2026-12-05",
        time: "08:30",
        passengers: 20,
        contactName: "Ирина Соколова",
        phone: "+7 (495) 120-45-90",
        organization: "ООО «Северный Путь»",
        notes: "Корпоративная поездка сотрудников в филиал в Ярославле",
        isChildrenTrip: false,
      },
    });
    if (o1.data?.id) {
      await api("/api/carrier/orders", {
        method: "POST",
        jar: "carrier",
        body: {
          orderId: o1.data.id,
          action: "message",
          body: "Здравствуйте! Поездку подтверждаем, автобус Mercedes Sprinter зарезервирован.",
          offerAmount: 25000,
          offerRequisites: "ООО «ТрансЛайн», ИНН 7712345678, Р/с 40702810123450000001 в АО ТБанк, БИК 044525974",
          offerPurpose: "Оплата заказной перевозки Санкт-Петербург — Ярославль по счёту № TP-0001. Без НДС.",
          offerVat: "Без НДС (УСН)",
        },
      });
      await api("/api/carrier/orders", {
        method: "POST",
        jar: "carrier",
        body: { orderId: o1.data.id, action: "status", status: "completed" },
      });
      log("создана завершённая поездка № TP-0001 (Санкт-Петербург → Ярославль)");
    }

    // 2. Paid / reserved trip
    const o2 = await api("/api/orders", {
      method: "POST",
      jar: "customer2",
      body: {
        carrierId: carrId,
        origin: "Москва",
        destination: "Калуга",
        date: "2026-12-20",
        time: "09:00",
        passengers: 45,
        contactName: "Анна Морозова",
        phone: "+7 (812) 340-11-27",
        organization: "ГБОУ Гимназия № 15",
        notes: "Школьная экскурсия в Музей космонавтики, нужно уведомление ГАИ",
        isChildrenTrip: true,
      },
    });
    if (o2.data?.id) {
      await api("/api/carrier/orders", {
        method: "POST",
        jar: "carrier",
        body: {
          orderId: o2.data.id,
          action: "message",
          body: "Счёт выставлен, уведомление в Госавтоинспекцию сформируем сразу после подтверждения оплаты.",
          offerAmount: 52000,
          offerVat: "Без НДС (УСН)",
          offerRequisites: "ООО «ТрансЛайн», ИНН 7712345678, Р/с 40702810123450000001",
          offerPurpose: "Оплата детской заказной перевозки Москва — Калуга по счёту № TP-0002. Без НДС.",
        },
      });
      await api("/api/carrier/orders", {
        method: "POST",
        jar: "carrier",
        body: { orderId: o2.data.id, action: "status", status: "paid" },
      });
      log("создана оплаченная бронь (Москва → Калуга, ОПГД)");
    }

    // 3. Failed trip: Cancelled by customer
    const o3 = await api("/api/orders", {
      method: "POST",
      jar: "customer",
      body: {
        carrierId: carrId,
        origin: "Санкт-Петербург",
        destination: "Выборг",
        date: "2026-12-14",
        time: "10:00",
        passengers: 30,
        contactName: "Ирина Соколова",
        phone: "+7 (495) 120-45-90",
        organization: "Спортивный клуб «Витязь»",
        notes: "Выезд команды на турнир",
      },
    });
    if (o3.data?.id) {
      await api("/api/orders", {
        method: "PATCH",
        jar: "customer",
        body: {
          orderId: o3.data.id,
          action: "cancel",
          reason: "Турнир перенесён организаторами на январь, поездка отменена заказчиком",
        },
      });
      log("создана отменённая заказчиком сделка (Санкт-Петербург → Выборг)");
    }

    // 4. Failed trip: Declined by carrier
    const o4 = await api("/api/orders", {
      method: "POST",
      jar: "customer2",
      body: {
        carrierId: carrId,
        origin: "Москва",
        destination: "Сергиев Посад",
        date: "2026-12-12",
        time: "08:00",
        passengers: 50,
        contactName: "Анна Морозова",
        phone: "+7 (812) 340-11-27",
        notes: "Срочный выезд большой группы",
      },
    });
    if (o4.data?.id) {
      await api("/api/carrier/orders", {
        method: "POST",
        jar: "carrier",
        body: {
          orderId: o4.data.id,
          action: "status",
          status: "declined",
          reason: "Все туристические автобусы на 49+ мест уже заняты на эту дату",
        },
      });
      log("создана отклонённая перевозчиком сделка (Москва → Сергиев Посад)");
    }
  }

  // Tenders on marketplace
  await api("/api/tenders", {
    method: "POST",
    jar: "customer",
    body: {
      origin: "Москва",
      destination: "Нижний Новгород",
      date: "2026-12-25",
      time: "07:30",
      passengers: 35,
      targetBudget: 65000,
      contactName: "Ирина Соколова",
      phone: "+7 (495) 120-45-90",
      notes: "Тур выходного дня, нужен комфортабельный автобус с багажным отделением и климатом.",
    },
  });

  const reviews = await api("/api/owner/reviews", { jar: "owner" });
  log(`отзывов в кабинете владельца: ${reviews.data?.reviews?.length ?? 0}`);
  log(`перевозчиков в каталоге: ${carriers.length}`);
  log(`демо-аккаунт заказчика: customer@trans-port.ru / Zakazchik2026!`);
  log(`демо-аккаунт перевозчика: carrier@trans-port.ru / Perevozchik2026!`);
  log(`владелец: ${OWNER_LOGIN} / значение PLATFORM_ADMIN_KEY из .env`);

  console.log(results.map((line) => `• ${line}`).join("\n"));
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});

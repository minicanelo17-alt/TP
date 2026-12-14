/* Локальная (браузерная) замена серверной части /api/platform.
   Хранит данные в localStorage, повторяет форму ответов оригинального API. */
import {
  CITIES,
  DEFAULT_HERO_TAGLINE,
  SUBSCRIPTION_PRICE,
  parseAddressEndpoint,
  type AccountingDoc,
  type AdBanner,
  type Booking,
  type Carrier,
  type CarrierSubscription,
  type ChatMessage,
  type RouteBroadcast,
  type Trip,
  type Workspace,
} from "./types";
import { ALL_CHILDREN_EQUIPMENT_KEYS } from "./children-opgd";

type Role = "customer" | "carrier" | "admin";
type Body = Record<string, unknown>;

type Files = Record<number, { name: string; mime: string; content: string }>;

type DB = {
  v: number;
  seq: number;
  carriers: (Carrier & { ownerRole?: Role })[];
  bookings: (Booking & { owner: Role })[];
  broadcasts: (RouteBroadcast & { owner: Role })[];
  favorites: number[];
  subscriptions: CarrierSubscription[];
  docs: AccountingDoc[];
  files: Files;
  ads: AdBanner[];
  tickets: { id: number; email: string; message: string; createdAt: string }[];
  reviews: { id: number; carrierId: number; stars: number; message: string; name: string; createdAt: string }[];
  billing: Workspace["billing"];
  customerName: string;
  customerEmail: string | null;
  events: { id: number; event: string; at: string }[];
  mfa: boolean;
};

const KEY = "tp_local_db_v1";

export class AppError extends Error {
  code?: string;
  constructor(m: string, code?: string) {
    super(m);
    this.code = code;
  }
}
const fail = (m: string, code?: string): never => {
  throw new AppError(m, code);
};

const now = () => new Date().toISOString();
const str = (x: unknown) => (x == null ? "" : String(x)).trim();
const num = (x: unknown, d = 0) => (Number.isFinite(Number(x)) ? Number(x) : d);

const examples: [string, string, string, number, number, number, number, string, number, number, number][] = [
  ["СеверТранс", "Yutong ZK6122", "bus", 51, 45000, 49, 128, "white-coach", 2023, 18, 12],
  ["Балтик Бас", "Mercedes-Benz Sprinter", "minibus", 20, 32500, 49, 96, "silver-minibus", 2024, 14, 9],
  ["АвтоЛиния", "Setra S 516 HD", "bus", 49, 48000, 48, 84, "touring-coach", 2022, 22, 15],
  ["Невский экспресс", "Mercedes-Benz Tourismo", "bus", 53, 52000, 48, 72, "blue-coach", 2024, 16, 11],
  ["Волга Тревел", "Mercedes-Benz Sprinter", "minibus", 21, 35000, 47, 63, "silver-minibus", 2023, 9, 7],
  ["Горизонт", "Higer KLQ 6128", "bus", 47, 42000, 47, 52, "touring-coach", 2022, 11, 10],
  ["Межгород", "Yutong TC12", "bus", 55, 49500, 46, 41, "white-coach", 2023, 15, 8],
  ["Петербург Трансфер", "Volkswagen Crafter", "minibus", 22, 36000, 46, 35, "silver-minibus", 2024, 7, 6],
  ["Ладога Трансфер", "Mercedes-Benz V-Class", "van", 7, 24000, 48, 39, "silver-minibus", 2023, 6, 8],
];

const DEFAULT_ADS: Omit<AdBanner, "id" | "active" | "views" | "clicks">[] = [
  { position: 1, durationSeconds: 60, badgeText: "Генеральный партнёр", advertiserName: "СеверТранс Автопарк", advertiserInn: "7810452310", title: "Корпоративные и междугородние автобусы VIP-класса", subtitle: "Собственный парк 18 туристических лайнеров Yutong и Mercedes-Benz 2023–2025 г. Подача в любую точку СПб и Москвы за 30 минут, работаем по ЭДО с НДС.", ctaText: "Смотреть автопарк", targetUrl: "/?view=search", imageUrl: "/images/white-coach.jpg" },
  { position: 2, durationSeconds: 30, badgeText: "Страховой партнёр", advertiserName: "АльфаСтрахование Перевозки", advertiserInn: "7713056834", title: "Оформление полисов ОСГОП и КАСКО для автобусных парков", subtitle: "Специальный корпоративный тариф для перевозчиков площадки TransPort — онлайн-выпуск полиса за 15 минут со скидкой 15%.", ctaText: "Узнать условия", targetUrl: "/?view=carrier", imageUrl: "/images/blue-coach.jpg" },
  { position: 3, durationSeconds: 30, badgeText: "Топливный сервис", advertiserName: "Е100 Бизнес Карты", advertiserInn: "7704512901", title: "Топливные карты для заказных перевозчиков с возвратом НДС 20%", subtitle: "Скидка до 4 ₽ с литра дизельного топлива на 14 000 АЗС по всей России и автоматические закрывающие УПД для бухгалтерии.", ctaText: "Для перевозчиков", targetUrl: "/?view=carrier", imageUrl: "/images/touring-coach.jpg" },
  { position: 4, durationSeconds: 30, badgeText: "Оборудование для автопарков", advertiserName: "ГЛОНАСС Мониторинг Про", advertiserInn: "7841098211", title: "Тахографы СКЗИ и ЭРА-ГЛОНАСС по Постановлению № 2216", subtitle: "Установка и калибровка за 1 день с выездом в ваш автопарк. Полный пакет документов для Ространснадзора и детских перевозок.", ctaText: "Подключить парк", targetUrl: "/?view=carrier", imageUrl: "/images/silver-minibus.jpg" },
];

function seed(): DB {
  const carriers: DB["carriers"] = examples.map(
    ([name, model, kind, seats, price, rating, reviews, image, year, fleetSize, experienceYears], i) => {
      const inn = `78${String(10452310 + i * 137).slice(0, 8)}`;
      const kids = i % 3 !== 2 && kind !== "van";
      return {
        id: i + 1, name, model, kind, seats, price, rating, reviews, year, fleetSize, experienceYears,
        image: `/images/${image}.jpg`,
        gallery: [`/images/${image}.jpg`, i % 2 === 0 ? "/images/touring-coach.jpg" : "/images/white-coach.jpg"],
        verified: true, status: "active", subscriptionStatus: "active", subscriptionUntil: null,
        inn, licenseNumber: `АК-78-00${1420 + i}`,
        paymentTerms: "Безналичный расчёт (с НДС / без НДС), СБП, ЭДО, договор фрахтования",
        paymentRequisites: `ООО «${name}» · ИНН ${inn} · Р/с 4070281040000000${1100 + i} в АО «ТБанк» (БИК 044525974) / СБП по номеру диспетчерской`,
        childrenAllowed: kids, gaiNotificationSupport: i % 2 === 0 && kind !== "van",
        childrenEquipment: kids ? [...ALL_CHILDREN_EQUIPMENT_KEYS] : [],
        phone: `+7 (812) 000-00-${String(i + 1).padStart(2, "0")}`,
        email: `carrier-${i + 1}@example.invalid`,
        cities: i < 6 ? [...CITIES] : CITIES.slice(0, 12),
        amenities: i % 3 === 0 ? ["climate", "wifi", "luggage", "usb", "recline", "glonass", "safety"] : i % 3 === 1 ? ["climate", "usb", "luggage", "glonass", "safety"] : ["climate", "luggage", "recline", "mic", "safety"],
        about: `${name} — лицензированная транспортная компания (${fleetSize} ед. техники в собственном парке, ${experienceYears} лет на рынке). Выполняем междугородние заказные перевозки, корпоративные выезды, трансферы и экскурсионное обслуживание. Весь транспорт оснащён ГЛОНАСС и застрахован по ОСГОП.`,
        demo: true, unavailableDates: [],
      };
    },
  );
  // Демо-перевозчик «моя компания» для кабинета перевозчика
  carriers.push({
    ...carriers[0], id: 100, name: "Демо Автопарк (ваша компания)", model: "Yutong ZK6122H9", demo: false,
    ownerRole: "carrier", rating: 0, reviews: 0, email: "partner@example.invalid", phone: "+7 (812) 555-00-00",
    subscriptionUntil: new Date(Date.now() + 25 * 864e5).toISOString(),
    about: "Демонстрационная карточка перевозчика. Отредактируйте её в кабинете.",
  });
  return {
    v: 1, seq: 1000, carriers, bookings: [], broadcasts: [], favorites: [],
    subscriptions: [], docs: [], files: {},
    ads: DEFAULT_ADS.map((a, i) => ({ ...a, id: i + 1, active: true, views: 120 + i * 37, clicks: 9 + i * 3 })),
    tickets: [], reviews: [],
    billing: {
      recipientName: "ИП Сорочинский Никита Владимирович", inn: "760216536627", kpp: "", bankName: "АО «ТБанк»",
      bik: "044525974", settlementAccount: "40802810000000000000", correspondentAccount: "30101810145250000974",
      subscriptionPrice: SUBSCRIPTION_PRICE, heroTagline: DEFAULT_HERO_TAGLINE, onlinePaymentReady: false,
    },
    customerName: "Гость", customerEmail: null, events: [{ id: 1, event: "Вход на площадку", at: now() }], mfa: false,
  };
}

let db: DB = load();
function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as DB;
  } catch { /* ignore */ }
  return seed();
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    // переполнение: убираем файлы
    db.files = {};
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* ignore */ }
  }
}
export function resetLocalDb() {
  db = seed();
  save();
}
const id = () => ++db.seq;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

const normalizeCity = (x: string) => parseAddressEndpoint(x).city.trim().toLowerCase().replaceAll("ё", "е");
const live = (c: Carrier) => c.status === "active" && c.subscriptionStatus !== "expired";
const publicCarriers = () => db.carriers.filter((c) => live(c) && !("ownerRole" in c && c.ownerRole && c.subscriptionStatus !== "active"));
function fits(c: Carrier, t: Trip) {
  const served = c.cities.map(normalizeCity);
  return (!t.withChildren || !!c.childrenAllowed) && !c.unavailableDates?.includes(t.date) && c.seats >= t.passengers &&
    served.includes(normalizeCity(t.origin)) && served.includes(normalizeCity(t.destination));
}
export function searchCatalog(t?: Trip): Carrier[] {
  const busy = t ? db.bookings.filter((b) => b.date === t.date && ["approved", "paid"].includes(b.status)).map((b) => b.carrierId) : [];
  return clone(publicCarriers().filter((c) => !t || (fits(c, t) && !busy.includes(c.id)))
    .sort((a, b) => b.rating - a.rating || b.reviews - a.reviews));
}
export function publicAds() {
  return clone(db.ads.filter((a) => a.active).sort((a, b) => a.position - b.position));
}
export function heroTagline() {
  return db.billing.heroTagline;
}

const myFleet = () => db.carriers.filter((c) => c.ownerRole === "carrier");
const sysMsg = (body: string): ChatMessage => ({ id: id(), senderRole: "system", senderName: "TransPort", body, attachmentId: null, attachmentName: null, offerAmount: null, offerPaymentUrl: null, offerRequisites: null, createdAt: now() });
const withCount = (b: Booking) => ({ ...b, messageCount: b.messages?.length || 0 });

function workspace(role: Role): Workspace {
  const fleetIds = myFleet().map((c) => c.id);
  const fleet = role === "carrier" ? myFleet() : [];
  return clone({
    account: role === "admin"
      ? { id: "owner", name: "Владелец площадки", email: "owner@transport.local", role: "admin", hasPassword: true, mfaEnabled: db.mfa }
      : role === "carrier"
        ? { id: "carrier-demo", name: "Демо Автопарк", email: "partner@example.invalid", role: "carrier", hasPassword: true, mfaEnabled: db.mfa }
        : { id: "guest", name: db.customerName, email: db.customerEmail, role: "customer", hasPassword: !!db.customerEmail, mfaEnabled: db.mfa },
    favorites: db.favorites,
    bookings: db.bookings.filter((b) => b.owner === "customer").map(withCount).reverse(),
    incoming: role !== "customer" ? db.bookings.filter((b) => fleetIds.includes(b.carrierId)).map(withCount).reverse() : [],
    broadcasts: db.broadcasts.filter((b) => b.owner === "customer").reverse(),
    openBroadcasts: role !== "customer" ? db.broadcasts.filter((b) => b.status === "open").reverse() : [],
    fleet,
    subscriptions: role === "carrier" ? db.subscriptions : [],
    accountingDocs: role === "carrier" ? db.docs : [],
    ads: publicAds(),
    billing: db.billing,
    previewOwnerReady: true,
  });
}

function adminData() {
  const paid = db.subscriptions.filter((s) => ["paid", "demo_paid"].includes(s.status));
  const routes: Record<string, number> = {};
  [...db.bookings, ...db.broadcasts].forEach((b) => {
    const k = `${parseAddressEndpoint(b.origin).city} → ${parseAddressEndpoint(b.destination).city}`;
    routes[k] = (routes[k] || 0) + 1;
  });
  const real = db.carriers.filter((c) => !c.demo);
  return clone({
    fleet: db.carriers,
    orders: db.bookings.map(withCount).reverse(),
    tickets: db.tickets,
    subscriptions: db.subscriptions,
    accountingDocs: db.docs,
    ads: [...db.ads].sort((a, b) => a.position - b.position),
    billing: db.billing,
    analytics: {
      onlineNow: 3, onlineCustomers: 1, onlineCarriers: 1, onlineAdmins: 1,
      onlineFeed: [
        { role: "customer", currentView: "search", device: "Chrome · Windows", secondsAgo: 4 },
        { role: "carrier", currentView: "carrier", device: "Safari · iPhone", secondsAgo: 18 },
        { role: "admin", currentView: "admin", device: "Этот браузер", secondsAgo: 0 },
      ],
      active24h: 12, active7d: 47, totalAccounts: 3 + real.length, registeredCustomers: db.customerEmail ? 1 : 0,
      registeredCarriers: real.length, totalCarriersInDb: db.carriers.length,
      realSubscribedCarriers: real.filter((c) => c.subscriptionStatus === "active").length,
      unpaidCarriers: real.filter((c) => c.subscriptionStatus !== "active").length,
      mrrEstimate: real.filter((c) => c.subscriptionStatus === "active").length * db.billing.subscriptionPrice,
      paidSubscriptionsTotalAmount: paid.reduce((s, x) => s + x.amount, 0), paidSubscriptionsCount: paid.length,
      pendingInvoicesCount: db.subscriptions.filter((s) => s.status === "invoice_sent" || s.status === "pending").length,
      issuedActsCount: db.subscriptions.filter((s) => s.actNumber).length,
      totalBookings: db.bookings.length, totalBroadcasts: db.broadcasts.length,
      avgOrderValue: db.bookings.length ? Math.round(db.bookings.reduce((s, b) => s + b.amount, 0) / db.bookings.length) : 0,
      totalAdViews: db.ads.reduce((s, a) => s + a.views, 0), totalAdClicks: db.ads.reduce((s, a) => s + a.clicks, 0),
      topRoutes: Object.entries(routes).map(([route, count]) => ({ route, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    },
  });
}

const findBooking = (bid: unknown) => db.bookings.find((b) => b.id === num(bid)) || fail("Заявка не найдена.");
const findCarrier = (cid: unknown) => db.carriers.find((c) => c.id === num(cid)) || fail("Перевозчик не найден.");

function addFile(name: string, mime: string, content: string) {
  const fid = id();
  db.files[fid] = { name, mime, content };
  return fid;
}

function makeBooking(b: Body, c: Carrier, extra: Partial<Booking> = {}): Booking & { owner: Role } {
  const name = str(b.contactName || b.name) || db.customerName;
  const phone = str(b.phone);
  if (!phone && !extra.phone) fail("Укажите телефон для связи.");
  const bk: Booking & { owner: Role } = {
    id: id(), owner: "customer", carrierId: c.id, carrierName: c.name, carrierImage: c.image,
    carrierPhone: c.phone, carrierEmail: c.email, carrierDirectPaymentUrl: c.directPaymentUrl || "",
    carrierPaymentRequisites: c.paymentRequisites || "", carrierChildrenAllowed: c.childrenAllowed,
    carrierGaiSupport: c.gaiNotificationSupport, demo: c.demo,
    origin: str(b.origin), destination: str(b.destination), date: str(b.date), passengers: num(b.passengers, 1),
    time: str(b.time) || "09:00", pickup: str(b.pickup), contactName: name, phone, email: str(b.email),
    organization: str(b.organization), notes: str(b.notes), isChildrenTrip: !!b.isChildrenTrip,
    childrenUnder7: !!b.childrenUnder7, chaperonesCount: num(b.chaperonesCount),
    gaiStatus: b.isChildrenTrip ? "required" : "", gaiRegNumber: null,
    status: "pending", amount: c.price, notification: "", documentId: null, documentName: null, reviewId: null,
    messages: [sysMsg(`Заявка отправлена перевозчику «${c.name}». Чат сделки открыт — обменивайтесь документами и договоритесь об оплате напрямую.`)],
    createdAt: now(), ...extra,
  };
  db.customerName = name || db.customerName;
  return bk;
}

function run(role: Role, b: Body): Record<string, unknown> {
  const action = str(b.action);
  if (str(b.website) || str(b.company_url)) fail("Запрос отклонён.");
  switch (action) {
    case "pingPresence": case "sandboxSwitchRole": case "syncPayment": case "syncSubscription": case "claim":
      return { ok: true };
    case "search":
      return { carriers: searchCatalog({ origin: str(b.origin), destination: str(b.destination), date: str(b.date), passengers: num(b.passengers, 1), withChildren: !!b.withChildren }) };
    case "favorite": {
      const cid = num(b.carrierId);
      db.favorites = b.saved ? [...new Set([...db.favorites, cid])] : db.favorites.filter((f) => f !== cid);
      return { ok: true };
    }
    case "register": case "login": {
      const email = str(b.email);
      if (!email.includes("@")) fail("Укажите корректный email.");
      db.customerEmail = email;
      if (str(b.name)) db.customerName = str(b.name);
      db.events.push({ id: id(), event: action === "login" ? "Вход в аккаунт" : "Регистрация аккаунта", at: now() });
      return { ok: true };
    }
    case "ownerLogin":
      return { ok: true };
    case "logout":
      db.customerEmail = null;
      db.customerName = "Гость";
      return { ok: true };
    case "support": {
      const t = { id: id(), email: str(b.email), message: str(b.message), createdAt: now() };
      if (!t.message) fail("Опишите вопрос.");
      db.tickets.unshift(t);
      return { id: t.id };
    }
    case "book": {
      const c = findCarrier(b.carrierId);
      if (b.consent === false) fail("Подтвердите согласие на обработку персональных данных.");
      const bk = makeBooking(b, c);
      db.bookings.push(bk);
      return { id: bk.id };
    }
    case "demoApprove": case "approve": {
      const bk = findBooking(b.id);
      const c = findCarrier(bk.carrierId);
      bk.status = "approved";
      const docName = bk.isChildrenTrip ? `Договор-фрахтования-ОПГД-TP-${bk.id}.txt` : `Договор-и-счёт-TP-${bk.id}.txt`;
      bk.documentId = addFile(docName, "text/plain", [
        `ДОГОВОР ФРАХТОВАНИЯ И СЧЁТ № TP-${bk.id} (ДЕМО-ОБРАЗЕЦ)`, "-".repeat(60),
        `Перевозчик: ${c.name} (ИНН ${c.inn}, лицензия ${c.licenseNumber || "—"})`,
        `Транспорт: ${c.model}, ${c.seats} мест`, `Маршрут: ${bk.origin} — ${bk.destination}`,
        `Дата: ${bk.date}, ${bk.time}`, `Пассажиры: ${bk.passengers}`, `Заказчик: ${bk.contactName} (${bk.phone})`,
        `Стоимость: ${bk.amount.toLocaleString("ru-RU")} ₽`, `Реквизиты для оплаты: ${c.paymentRequisites || "—"}`,
      ].join("\n"));
      bk.documentName = docName;
      if (bk.isChildrenTrip) { bk.gaiStatus = "registered"; bk.gaiRegNumber = `УВ-78-${10400 + bk.id}`; }
      bk.messages = [...(bk.messages || []), {
        ...sysMsg(""), senderRole: "carrier", senderName: c.name,
        body: `Здравствуйте! Подтверждаем поездку. Договор и счёт во вложении. Стоимость — ${bk.amount.toLocaleString("ru-RU")} ₽.`,
        attachmentId: bk.documentId, attachmentName: docName, offerAmount: bk.amount,
        offerPaymentUrl: c.directPaymentUrl || null, offerRequisites: c.paymentRequisites || null,
      }];
      return { ok: true };
    }
    case "decline": { const bk = findBooking(b.id); bk.status = "rejected"; bk.messages?.push(sysMsg("Перевозчик отклонил заявку.")); return { ok: true }; }
    case "cancel": { const bk = findBooking(b.id); bk.status = "canceled"; bk.messages?.push(sysMsg("Заявка отменена заказчиком.")); return { ok: true }; }
    case "pay": case "confirmDirectPayment": { const bk = findBooking(b.id); bk.status = "paid"; bk.messages?.push(sysMsg("Оплата подтверждена. Поездка закреплена за перевозчиком.")); return { ok: true }; }
    case "completeTrip": case "confirmTripCompleted": {
      const bk = findBooking(b.id);
      bk.status = "completed";
      const who = b.byCarrier ? "Перевозчик" : "Заказчик";
      bk.messages?.push(sysMsg(`${who} подтвердил(а) успешное завершение поездки. Рейс выполнен, сделка закрыта!`));
      return { ok: true };
    }
    case "updateGaiStatus": { const bk = findBooking(b.id); bk.gaiStatus = str(b.status || b.gaiStatus) || "registered"; bk.gaiRegNumber = str(b.regNumber || b.gaiRegNumber) || bk.gaiRegNumber; bk.messages?.push(sysMsg(`Статус уведомления ГАИ обновлён${bk.gaiRegNumber ? `: № ${bk.gaiRegNumber}` : ""}.`)); return { ok: true }; }
    case "sendChatMessage": {
      const bk = findBooking(b.id);
      const provider = !!b.asProvider;
      let attachmentId: number | null = null;
      if (b.fileBase64) attachmentId = addFile(str(b.fileName) || "file", str(b.fileMime), `base64:${b.fileBase64}`);
      const offer = b.offerAmount != null && provider ? num(b.offerAmount) : null;
      bk.messages = [...(bk.messages || []), {
        id: id(), senderRole: provider ? "carrier" : "customer", senderName: provider ? bk.carrierName : bk.contactName,
        body: str(b.body), attachmentId, attachmentName: attachmentId ? str(b.fileName) : null,
        offerAmount: offer, offerPaymentUrl: str(b.offerPaymentUrl) || null, offerRequisites: str(b.offerRequisites) || null, createdAt: now(),
      }];
      if (offer) bk.amount = offer;
      return { ok: true };
    }
    case "createBroadcast": {
      if (!str(b.origin) || !str(b.destination)) fail("Укажите маршрут.");
      const br: RouteBroadcast & { owner: Role } = {
        id: id(), owner: "customer", origin: str(b.origin), destination: str(b.destination),
        originCity: parseAddressEndpoint(str(b.origin)).city, destinationCity: parseAddressEndpoint(str(b.destination)).city,
        date: str(b.date), time: str(b.time) || "09:00", passengers: num(b.passengers, 1),
        isChildrenTrip: !!b.isChildrenTrip, childrenUnder7: !!b.childrenUnder7, chaperonesCount: num(b.chaperonesCount),
        targetBudget: b.targetBudget ? num(b.targetBudget) : null, notes: str(b.notes), organization: str(b.organization),
        status: "open", acceptedOfferId: null, bookingId: null, offers: [], createdAt: now(),
      };
      (br as unknown as Body).contactName = str(b.contactName || b.name);
      (br as unknown as Body).phone = str(b.phone);
      db.broadcasts.push(br);
      return { id: br.id };
    }
    case "simulateBroadcastOffers": {
      const br = db.broadcasts.find((x) => x.id === num(b.broadcastId)) || fail("Тендер не найден.");
      const pool = publicCarriers().filter((c) => c.seats >= br.passengers && !br.offers.some((o) => o.carrierId === c.id)).slice(0, 3);
      pool.forEach((c, i) => br.offers.push({
        id: id(), broadcastId: br.id, carrierId: c.id, carrierName: c.name, carrierModel: c.model, carrierImage: c.image,
        carrierSeats: c.seats, carrierFleetSize: c.fleetSize, carrierRating: c.rating, carrierReviews: c.reviews,
        carrierVerified: c.verified, carrierPhone: c.phone, price: Math.round(c.price * (0.9 + i * 0.05) / 500) * 500,
        vehicleProposed: `${c.model}, ${c.seats} мест`, comment: ["Подача за 30 минут, водитель с опытом 10+ лет.", "Работаем по договору, ЭДО, с НДС.", "Можем предложить скидку при оплате по СБП."][i % 3],
        status: "pending", createdAt: now(),
      }));
      return { added: pool.length };
    }
    case "submitBroadcastOffer": {
      const br = db.broadcasts.find((x) => x.id === num(b.broadcastId)) || fail("Тендер не найден.");
      const c = findCarrier(b.carrierId);
      if (!num(b.price)) fail("Укажите цену.");
      br.offers.push({ id: id(), broadcastId: br.id, carrierId: c.id, carrierName: c.name, carrierModel: c.model, carrierImage: c.image, carrierSeats: c.seats, carrierFleetSize: c.fleetSize, carrierRating: c.rating, carrierReviews: c.reviews, carrierVerified: c.verified, carrierPhone: c.phone, price: num(b.price), vehicleProposed: `${c.model}, ${c.seats} мест`, comment: str(b.comment), status: "pending", createdAt: now() });
      return { ok: true };
    }
    case "acceptBroadcastOffer": {
      const br = db.broadcasts.find((x) => x.id === num(b.broadcastId)) || fail("Тендер не найден.");
      const o = br.offers.find((x) => x.id === num(b.offerId)) || fail("Предложение не найдено.");
      const c = findCarrier(o.carrierId);
      const extra = br as unknown as Body;
      const bk = makeBooking({ ...br, contactName: extra.contactName, phone: extra.phone || "—" }, c, { amount: o.price });
      bk.status = "approved";
      bk.messages?.push(sysMsg(`Вы выбрали предложение «${c.name}» на ${o.price.toLocaleString("ru-RU")} ₽ из тендера.`));
      db.bookings.push(bk);
      br.offers.forEach((x) => (x.status = x.id === o.id ? "accepted" : "rejected"));
      br.status = "matched"; br.acceptedOfferId = o.id; br.bookingId = bk.id;
      return { bookingId: bk.id, carrierName: c.name };
    }
    case "cancelBroadcast": { const br = db.broadcasts.find((x) => x.id === num(b.broadcastId || b.id)); if (br) br.status = "canceled"; return { ok: true }; }
    case "availability": {
      const c = findCarrier(b.carrierId);
      const d = str(b.date);
      c.unavailableDates = b.block ? [...new Set([...(c.unavailableDates || []), d])] : (c.unavailableDates || []).filter((x) => x !== d);
      return { ok: true };
    }
    case "review": {
      const bk = findBooking(b.id);
      const rid = id();
      db.reviews.push({ id: rid, carrierId: bk.carrierId, stars: num(b.stars, 5), message: str(b.message), name: bk.contactName, createdAt: now() });
      bk.reviewId = rid;
      const c = findCarrier(bk.carrierId);
      c.rating = Math.round((c.rating * c.reviews + num(b.stars, 5) * 10) / (c.reviews + 1));
      c.reviews += 1;
      return { ok: true };
    }
    case "dispatchLink":
      return { url: `${location.origin}/?invite=demo-${num(b.id)}#invite=demo-${num(b.id)}`, email: findCarrier(findBooking(b.id).carrierId).email };
    case "uploadCarrierImage":
      return { url: `data:image/jpeg;base64,${str(b.imageBase64)}` };
    case "registerCarrier": case "updateCarrier": {
      const fields: Partial<Carrier> = {
        name: str(b.name || b.company), model: str(b.model), kind: str(b.kind) || "bus", seats: num(b.seats, 20),
        price: num(b.price, 30000), phone: str(b.phone), email: str(b.email), inn: str(b.inn), website: str(b.website),
        licenseNumber: str(b.licenseNumber), paymentTerms: str(b.paymentTerms), directPaymentUrl: str(b.directPaymentUrl),
        paymentRequisites: str(b.paymentRequisites), fleetSize: num(b.fleetSize, 1), experienceYears: num(b.experienceYears, 1),
        year: num(b.year, 2023), about: str(b.about),
        cities: Array.isArray(b.cities) ? (b.cities as string[]) : str(b.cities).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean),
        amenities: (b.amenities as string[]) || [], childrenAllowed: !!b.childrenAllowed,
        gaiNotificationSupport: !!b.gaiNotificationSupport, childrenEquipment: (b.childrenEquipment as string[]) || [],
        image: str(b.image) || "/images/white-coach.jpg", gallery: (b.gallery as string[])?.length ? (b.gallery as string[]) : [str(b.image) || "/images/white-coach.jpg"],
      };
      if (action === "updateCarrier") {
        const c = findCarrier(b.carrierId);
        Object.entries(fields).forEach(([k, v]) => { if (v !== "" && v != null) (c as Body)[k] = v; });
        return { ok: true };
      }
      if (!fields.name) fail("Укажите название компании.");
      const c = { id: id(), rating: 0, reviews: 0, verified: false, status: "active", subscriptionStatus: "pending", subscriptionUntil: null, demo: false, ownerRole: "carrier" as Role, unavailableDates: [], ...fields } as DB["carriers"][number];
      db.carriers.push(c);
      return { ok: true, id: c.id, needsSubscription: true };
    }
    case "moderate": { const c = findCarrier(b.carrierId); c.status = b.approve ? "active" : "hidden"; c.verified = !!b.approve; return { ok: true }; }
    case "adminImport": {
      const rows = (b.rows as Record<string, string>[]) || [];
      let count = 0;
      rows.forEach((r) => {
        db.carriers.push({ id: id(), name: r.company, model: r.model, kind: r.kind || "bus", seats: num(r.seats, 20), price: num(r.price, 30000), phone: r.phone, email: r.email, cities: r.cities.split(/[|;,]/).map((x) => x.trim()).filter(Boolean), inn: r.inn || "", fleetSize: num(r.fleetSize, 1), experienceYears: num(r.experienceYears, 1), year: num(r.year, 2022), rating: 0, reviews: 0, verified: true, status: "active", subscriptionStatus: "active", image: "/images/white-coach.jpg", gallery: ["/images/white-coach.jpg"], amenities: ["climate", "luggage"], about: r.about || `${r.company} — заказные перевозки.`, demo: false, unavailableDates: [] });
        count++;
      });
      return { count, skipped: rows.length - count };
    }
    case "subscribeCarrier": {
      const months = num(b.months, 1);
      const price = db.billing.subscriptionPrice;
      const amount = months === 12 ? 54890 : price * months;
      const fleet = myFleet();
      const demo = str(b.method) === "demo";
      const start = new Date();
      const end = new Date(Date.now() + months * 30 * 864e5);
      const s: CarrierSubscription = {
        id: id(), carrierId: fleet[0]?.id ?? null, carrierName: fleet[0]?.name, months, amount, method: str(b.method),
        status: demo ? "demo_paid" : "invoice_sent", serviceTitle: `Подписка TransPort на ${months} мес.`,
        invoiceNumber: `TP-${new Date().getFullYear()}-${db.seq}`, actNumber: null, payerName: str(b.payerName) || fleet[0]?.name || "", payerInn: str(b.payerInn),
        periodStart: demo ? start.toISOString() : null, periodEnd: demo ? end.toISOString() : null, paidAt: demo ? now() : null, createdAt: now(),
      };
      db.subscriptions.unshift(s);
      if (demo) fleet.forEach((c) => { c.subscriptionStatus = "active"; c.subscriptionUntil = end.toISOString(); });
      return { ok: true, id: s.id, invoiceNumber: s.invoiceNumber, status: s.status };
    }
    case "reportInvoicePaid": {
      const s = db.subscriptions.find((x) => x.id === num(b.id || b.subscriptionId));
      if (s) { s.status = "pending"; if (b.fileBase64) s.paymentProofDocId = addFile(str(b.fileName), str(b.fileMime), `base64:${b.fileBase64}`); }
      return { ok: true };
    }
    case "adminConfirmSubscription": {
      const s = db.subscriptions.find((x) => x.id === num(b.id || b.subscriptionId)) || fail("Счёт не найден.");
      s.status = "paid"; s.paidAt = now(); s.periodStart = now(); s.periodEnd = new Date(Date.now() + s.months * 30 * 864e5).toISOString();
      db.carriers.filter((c) => c.id === s.carrierId || c.ownerRole === "carrier").forEach((c) => { c.subscriptionStatus = "active"; c.subscriptionUntil = s.periodEnd as string; });
      return { ok: true };
    }
    case "adminGrantDays": {
      const c = findCarrier(b.carrierId);
      const base = c.subscriptionUntil ? Math.max(Date.now(), new Date(c.subscriptionUntil).getTime()) : Date.now();
      c.subscriptionUntil = new Date(base + num(b.days, 30) * 864e5).toISOString(); c.subscriptionStatus = "active";
      return { ok: true };
    }
    case "adminIssueInvoice": {
      const amount = num(b.amount, db.billing.subscriptionPrice);
      const s: CarrierSubscription = { id: id(), carrierId: num(b.carrierId) || null, carrierName: str(b.payerName || b.counterpartyName), months: num(b.months, 1), amount, method: "invoice", status: "invoice_sent", serviceTitle: str(b.serviceTitle) || "Подписка TransPort", invoiceNumber: `TP-${new Date().getFullYear()}-${db.seq}`, payerName: str(b.payerName || b.counterpartyName), payerInn: str(b.payerInn || b.counterpartyInn), periodStart: null, periodEnd: null, paidAt: null, createdAt: now() };
      db.subscriptions.unshift(s);
      return { id: s.id, invoiceNumber: s.invoiceNumber };
    }
    case "adminIssueClosingAct": {
      const s = db.subscriptions.find((x) => x.id === num(b.id || b.subscriptionId)) || fail("Счёт не найден.");
      s.actNumber = `АКТ-${s.invoiceNumber}`; s.actIssuedAt = now();
      return { actNumber: s.actNumber };
    }
    case "uploadAccountingDoc": {
      const fid = addFile(str(b.fileName) || "document", str(b.fileMime || b.mime), `base64:${str(b.fileBase64)}`);
      const d: AccountingDoc = { id: fid, subscriptionId: num(b.subscriptionId) || null, carrierId: num(b.carrierId) || null, docType: str(b.docType) || "contract", docNumber: str(b.docNumber), counterpartyName: str(b.counterpartyName), counterpartyInn: str(b.counterpartyInn), amount: num(b.amount), fileName: str(b.fileName) || "document", mime: str(b.fileMime || b.mime), createdAt: now() };
      db.docs.unshift(d);
      return { ok: true, id: d.id };
    }
    case "saveAdBanner": {
      const existing = b.id ? db.ads.find((a) => a.id === num(b.id)) : undefined;
      const patch = { position: num(b.position, db.ads.length + 1), title: str(b.title), subtitle: str(b.subtitle), advertiserName: str(b.advertiserName), advertiserInn: str(b.advertiserInn), ctaText: str(b.ctaText), targetUrl: str(b.targetUrl), imageUrl: str(b.imageUrl) || (b.imageBase64 ? `data:image/jpeg;base64,${b.imageBase64}` : "/images/white-coach.jpg"), badgeText: str(b.badgeText), durationSeconds: Math.max(5, num(b.durationSeconds, 30)) };
      if (existing) Object.assign(existing, patch, { active: b.active === undefined ? existing.active : !!b.active });
      else db.ads.push({ id: id(), active: true, views: 0, clicks: 0, ...patch });
      return { ok: true };
    }
    case "toggleAdBanner": { const a = db.ads.find((x) => x.id === num(b.id)); if (a) a.active = b.active === undefined ? !a.active : !!b.active; return { ok: true }; }
    case "deleteAdBanner": db.ads = db.ads.filter((x) => x.id !== num(b.id)); return { ok: true };
    case "trackAdEvent": { const a = db.ads.find((x) => x.id === num(b.id || b.adId)); if (a) { if (str(b.event || b.kind) === "click") a.clicks++; else a.views++; } return { ok: true }; }
    case "saveBillingSettings": {
      (["recipientName", "inn", "kpp", "bankName", "bik", "settlementAccount", "correspondentAccount"] as const).forEach((k) => { if (b[k] !== undefined) db.billing[k] = str(b[k]); });
      if (b.subscriptionPrice) db.billing.subscriptionPrice = num(b.subscriptionPrice, SUBSCRIPTION_PRICE);
      if (b.heroTagline !== undefined) db.billing.heroTagline = str(b.heroTagline) || DEFAULT_HERO_TAGLINE;
      return { ok: true };
    }
    case "saveHeroTagline": db.billing.heroTagline = str(b.heroTagline || b.tagline) || DEFAULT_HERO_TAGLINE; return { ok: true, heroTagline: db.billing.heroTagline };
    case "mfaBegin": return { secret: "JBSWY3DPEHPK3PXP", qr: "" };
    case "mfaConfirm": db.mfa = true; db.events.push({ id: id(), event: "Включена 2FA", at: now() }); return { recovery: Array.from({ length: 8 }, () => Math.random().toString(36).slice(2, 10).toUpperCase()) };
    case "mfaDisable": db.mfa = false; return { ok: true };
    case "changePassword": db.events.push({ id: id(), event: "Пароль изменён", at: now() }); return { ok: true };
    case "revokeSessions": return { ok: true };
  }
  return fail(`Действие «${action}» недоступно в локальной демо-версии.`);
}

async function mockGetLocal(mode: string, params: Record<string, string>, role: Role): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 60));
  if (mode === "catalog") return { carriers: searchCatalog() };
  if (mode === "session") return { ok: true };
  if (mode === "admin") return adminData();
  if (mode === "booking") {
    const bk = findBooking(params.id);
    return clone(withCount(bk));
  }
  if (mode === "supportTicket") return clone(db.tickets.find((t) => t.id === num(params.id)) || fail("Обращение не найдено."));
  if (mode === "security") {
    return { registered: true, mfaEnabled: db.mfa, remainingCodes: db.mfa ? 8 : 0, devices: [{ id: "this", device: navigator.userAgent.includes("Mobile") ? "Мобильный браузер" : "Этот браузер", createdAt: db.events[0]?.at || now(), lastSeenAt: now(), expiresAt: new Date(Date.now() + 30 * 864e5).toISOString(), current: true }], events: [...db.events].reverse() };
  }
  return workspace(role);
}

async function mockPostLocal(body: Body, role: Role): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 120));
  const res = run(role, body);
  save();
  return res;
}

export function mockFile(endpoint: string): Blob {
  const u = new URL(endpoint, location.origin);
  const parts = u.pathname.split("/");
  const tail = num(parts[parts.length - 1]);
  if (u.pathname.startsWith("/api/documents/gai/")) {
    const bk = findBooking(tail);
    return new Blob([[`ПАКЕТ ДОКУМЕНТОВ ДЛЯ ГОСАВТОИНСПЕКЦИИ (ОПГД, ПП РФ № 1527)`, `Заявка TP-${bk.id}`, `Перевозчик: ${bk.carrierName}`, `Маршрут: ${bk.origin} — ${bk.destination}`, `Дата и время: ${bk.date} ${bk.time}`, `Количество детей: ${bk.passengers}`, `Сопровождающих: ${bk.chaperonesCount || 0}`, "", "Список детей: ______________________"].join("\n")], { type: "text/plain;charset=utf-8" });
  }
  if (u.pathname.startsWith("/api/invoices/")) {
    const docId = u.searchParams.get("docId");
    if (docId) return fileBlob(num(docId));
    const s = db.subscriptions.find((x) => x.id === tail) || fail("Счёт не найден.");
    const kind = u.searchParams.get("kind");
    const B = db.billing;
    return new Blob([[kind === "act" ? `АКТ ОКАЗАННЫХ УСЛУГ № ${s.actNumber}` : `СЧЁТ НА ОПЛАТУ № ${s.invoiceNumber}`, `Исполнитель: ${B.recipientName}, ИНН ${B.inn}`, `Банк: ${B.bankName}, БИК ${B.bik}, р/с ${B.settlementAccount}, к/с ${B.correspondentAccount}`, `Заказчик: ${s.payerName} ${s.payerInn ? `ИНН ${s.payerInn}` : ""}`, `Услуга: ${s.serviceTitle || "Подписка TransPort"} (${s.months} мес.)`, `Сумма: ${s.amount.toLocaleString("ru-RU")} ₽, без НДС`].join("\n")], { type: "text/plain;charset=utf-8" });
  }
  return fileBlob(tail);
}
function fileBlob(fid: number) {
  const f = db.files[fid] || fail("Файл не найден.");
  if (f.content.startsWith("base64:")) {
    const bin = atob(f.content.slice(7));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: f.mime || "application/octet-stream" });
  }
  return new Blob([f.content], { type: "text/plain;charset=utf-8" });
}
// ---------- Общая часть площадки на сервере ----------
// Перевозчики, реклама, шапка, реквизиты, подписки, бухгалтерия и обращения, которые владелец
// меняет в кабинете, сохраняются в PostgreSQL (/api/platform/*) и подгружаются в браузер,
// поэтому их видят все посетители сайта. Заказы, чаты и избранное остаются в браузере.

export function seedSharedState() {
  const s = seed();
  return {
    carriers: s.carriers,
    ads: s.ads,
    billing: s.billing,
    subscriptions: [] as CarrierSubscription[],
    docs: [] as AccountingDoc[],
    files: {} as Files,
    tickets: [] as DB["tickets"],
  };
}

type SharedSlice = {
  rev: number;
  carriers?: DB["carriers"];
  ads?: AdBanner[];
  billing?: Workspace["billing"];
  subscriptions?: CarrierSubscription[];
  docs?: AccountingDoc[];
  files?: Files;
  tickets?: DB["tickets"];
};

const LOCAL_ONLY_ACTIONS = new Set([
  "pingPresence", "sandboxSwitchRole", "syncPayment", "syncSubscription", "claim", "ownerLogin",
  "logout", "search", "favorite", "register", "login", "support", "changePassword", "revokeSessions",
  "mfaBegin", "mfaConfirm", "mfaDisable", "sendChatMessage", "review", "book",
]);

let appliedRev = 0;
let inflight: Promise<void> | null = null;
let lastPull = 0;
const inBrowser = () => typeof window !== "undefined";

function applySlice(slice: SharedSlice, full: boolean, force = false) {
  if (!slice || typeof slice.rev !== "number") return;
  if (!force && slice.rev < appliedRev) return;
  appliedRev = Math.max(appliedRev, slice.rev);
  if (slice.carriers) {
    // Для посетителя сохраняем локальную демо-карточку кабинета перевозчика, которой нет в общем каталоге.
    const incoming = slice.carriers;
    const localOwn = full ? [] : db.carriers.filter((c) => c.ownerRole === "carrier" && !incoming.some((s) => s.id === c.id));
    db.carriers = [...incoming, ...localOwn];
  }
  if (slice.ads) db.ads = slice.ads;
  if (slice.billing) db.billing = { ...db.billing, ...slice.billing };
  if (full) {
    if (slice.subscriptions) db.subscriptions = slice.subscriptions;
    if (slice.docs) db.docs = slice.docs;
    if (slice.files) db.files = slice.files;
    if (slice.tickets) db.tickets = slice.tickets;
  }
  save();
}

async function pullShared(role: Role) {
  if (role === "admin") {
    const res = await fetch("/api/platform/admin", { cache: "no-store" });
    if (res.ok) {
      applySlice((await res.json()) as SharedSlice, true);
      return;
    }
  }
  const res = await fetch("/api/platform/public", { cache: "no-store" });
  if (res.ok) applySlice((await res.json()) as SharedSlice, false);
}

/** Подтягивает общие данные с сервера (не чаще раза в 1.5 с). */
function refreshShared(role: Role): Promise<void> {
  if (!inBrowser()) return Promise.resolve();
  if (inflight) return inflight;
  if (Date.now() - lastPull < 1500) return Promise.resolve();
  lastPull = Date.now();
  inflight = pullShared(role).catch(() => {}).finally(() => { inflight = null; });
  return inflight;
}

/** Принудительно обновляет админские данные с сервера (например, после одобрения анкеты). */
export async function forceRefreshAdmin(): Promise<void> {
  if (!inBrowser()) return;
  lastPull = 0;
  inflight = null;
  await pullShared("admin").catch(() => {});
}

/** Отправляет всю общую часть владельца на сервер; сервер возвращает итоговое состояние. */
async function pushAdmin() {
  const res = await fetch("/api/platform/admin", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rev: appliedRev,
      carriers: db.carriers, ads: db.ads, billing: db.billing, subscriptions: db.subscriptions,
      docs: db.docs, files: db.files, tickets: db.tickets,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    lastPull = 0;
    void refreshShared("admin");
    throw new AppError(data.error || "Не удалось сохранить изменения на сервере. Войдите в кабинет владельца заново.", "SERVER");
  }
  applySlice(data as SharedSlice, true, true);
}

async function pushSupport(body: Body) {
  await fetch("/api/platform/support", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: str(body.email), message: str(body.message) }),
  }).catch(() => {});
}

export async function mockGet(mode: string, params: Record<string, string>, role: Role): Promise<unknown> {
  await refreshShared(role);
  return mockGetLocal(mode, params, role);
}

export async function mockPost(body: Body, role: Role): Promise<unknown> {
  const res = await mockPostLocal(body, role);
  const action = str(body.action);
  if (role === "admin" && !LOCAL_ONLY_ACTIONS.has(action)) {
    await pushAdmin();
  } else if (action === "support") {
    await pushSupport(body);
  }
  return res;
}

export function reviewsFor(carrierId: number) {
  return clone(db.reviews.filter((r) => r.carrierId === carrierId).reverse());
}

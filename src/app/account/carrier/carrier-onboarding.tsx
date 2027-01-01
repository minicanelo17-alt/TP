"use client";
import Dispatch from "@/components/Dispatch";

import FleetMonitor from "@/components/FleetMonitor";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Baby,
  Building2,
  BusFront,
  CalendarDays,
  Check,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  CreditCard,
  LogOut,
  MapPin,
  Megaphone,
  Pencil,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  UsersRound,
  BarChart3,
} from "lucide-react";
import type { PublicUser } from "@/lib/auth";
import { AMENITIES, BUS_CLASSES, KINDS, money, plural } from "@/lib/types";
import { Brand, Button } from "@/components/ui";
import type { CarrierVehicleItem, OnboardingData } from "./carrier-types";
import CompanyFormModal from "./company-form-modal";
import VehicleModal from "./vehicle-modal";
import {
  AvailabilityCalendarModal,
  FleetVehicleCardBadge,
  OrdersTab,
  SubscriptionTab,
  TendersTab,
} from "./carrier-tabs";
import CarrierAnalyticsTab from "./carrier-analytics";

const DEFAULT_BUS_PHOTO = "/images/white-coach.jpg";

export default function CarrierOnboarding() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [data, setData] = useState<OnboardingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [showConditions, setShowConditions] = useState(false);
  const [dispatchOrder, setDispatchOrder] = useState<number>();
  const [boardMode, setBoardMode] = useState<"all" | "private" | "prices">("all");
  const [tab, setTab] = useState<"fleet" | "subscription" | "tenders" | "orders" | "analytics" | "monitor" | "dispatch">("fleet");
  useEffect(() => {
    const openMonitor = () => {if(window.location.hash==="#dispatch") setTab("dispatch"); if (window.location.hash === "#fleet-monitoring") setTab("monitor"); };
    const initial = window.setTimeout(openMonitor, 0);
    window.addEventListener("hashchange", openMonitor);
    return () => { clearTimeout(initial); window.removeEventListener("hashchange", openMonitor); };
  }, []);
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [vehicleModal, setVehicleModal] = useState<"create" | CarrierVehicleItem | null>(null);
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);

  const [ordersCount, setOrdersCount] = useState(0);
  const [tendersCount, setTendersCount] = useState(0);

  const notify = useCallback((text: string, isError = false) => {
    if (isError) {
      setError(text);
      setMessage("");
    } else {
      setMessage(text);
      setError("");
    }
  }, []);

  const refresh = useCallback(async () => {
    const account = await fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json());
    setUser(account.user || null);
    if (account.user?.role === "carrier") {
      const result = await fetch("/api/carrier/onboarding", { cache: "no-store" });
      if (!result.ok) throw new Error("Не удалось загрузить кабинет перевозчика.");
      const payload = (await result.json()) as OnboardingData;
      setData(payload);
      setOrdersCount(payload.counts?.orders || 0);
      setTendersCount(payload.counts?.tenders || 0);
    }
  }, []);

  useEffect(() => {
    refresh()
      .catch(() => setError("Не удалось загрузить данные. Обновите страницу."))
      .finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    if (data?.paymentStatus !== "pending") return;
    const timer = setInterval(() => {
      refresh().catch(() => {});
    }, 7000);
    return () => clearInterval(timer);
  }, [data?.paymentStatus, refresh]);

  const call = async (url: string, fields?: Record<string, unknown>, customMsg?: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields || {}),
      });
      const body = await result.json();
      if (!result.ok) throw new Error(body.error || "Не удалось выполнить действие.");
      if (body.url) {
        window.location.assign(body.url);
        return;
      }
      await refresh();
      setMessage(
        customMsg ||
          (url === "/api/carrier/promotion"
            ? `Бесплатные ${body.months} месяца оформлены!`
            : fields?.action === "submit"
              ? "Анкета отправлена на проверку! После одобрения компания сразу появится в каталоге."
              : "Данные сохранены."),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось выполнить действие.");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      window.location.assign("/account?mode=login");
    } finally {
      setBusy(false);
    }
  };

  const deleteVehicle = async (v: CarrierVehicleItem) => {
    if (!window.confirm(`Удалить «${v.model}» из вашего автопарка?`)) return;
    await call("/api/carrier/onboarding", { action: "deleteVehicle", id: v.id }, `Транспорт «${v.model}» удалён.`);
  };

  const hasProfile = Boolean(data?.profile);
  const showingLanding = !hasProfile || showConditions;
  const tariffPrice = data?.priceRub || 4990;

  const profileStatusMeta = (() => {
    const st = data?.profile?.status;
    if (st === "approved") {
      return {
        cls: "status-paid",
        text: "Опубликован в каталоге",
      };
    }
    if (st === "pending_review") {
      return {
        cls: "status-pending",
        text: "На проверке у модератора",
      };
    }
    if (st === "rejected") {
      return {
        cls: "status-cancelled",
        text: "Требует правок — отправьте повторно",
      };
    }
    return {
      cls: "status-pending",
      text: data?.paid ? "Готово к отправке на проверку" : "Ожидает оформления подписки",
    };
  })();

  const subUntilText = data?.periodEndsAt
    ? new Date(data.periodEndsAt).toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

  return (
    <div className="site-shell carrier-portal-shell">
      <header className="site-header">
        <div className="container header-inner">
          <a className="brand-button" href="/" aria-label="TransPort — на главную">
            <Brand />
          </a>
          <nav className="main-nav" aria-label="Навигация кабинета">
            <a className="carrier-search-link" href="/">
              <Search size={16} aria-hidden="true" />
              <span>Поиск транспорта</span>
            </a>
            {hasProfile && (
              <button
                type="button"
                className={!showingLanding ? "active" : ""}
                onClick={() => setShowConditions(false)}
              >
                <BusFront size={16} />
                <span>Мой кабинет</span>
              </button>
            )}
            <button
              type="button"
              className={showingLanding ? "active" : ""}
              onClick={() => setShowConditions(true)}
            >
              <Sparkles size={16} />
              <span>Условия размещения</span>
            </button>
          </nav>
          <div className="header-actions">
            {user && (
              <>
                <a href="/account" className="profile-button">
                  <span className="profile-avatar" aria-hidden="true">
                    <UserRound size={17} />
                  </span>
                  <span className="profile-label">{user.name}</span>
                </a>
                <button
                  type="button"
                  className="tp-security-link"
                  onClick={() => void handleLogout()}
                  disabled={busy}
                  title="Выйти из аккаунта"
                >
                  <LogOut size={15} />
                  <span>Выйти</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="container main-content carrier-portal-main">
        {error && (
          <div className="carrier-alert error" role="alert">
            <CircleAlert size={18} />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="carrier-alert success" role="status">
            <CircleCheck size={18} />
            <span>{message}</span>
          </div>
        )}

        {loading ? (
          <div className="carrier-panel">Загружаем ваш кабинет перевозчика…</div>
        ) : !user || user.role !== "carrier" ? (
          <div className="carrier-panel carrier-empty">
            <BusFront size={34} />
            <h2>Кабинет перевозчика</h2>
            <p>
              Пройдите простую регистрацию как перевозчик, чтобы увидеть условия размещения,
              заполнить анкету автопарка и получать прямые заявки без комиссий.
            </p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
              <a className="btn btn-lime" href="/account?role=carrier">
                Зарегистрироваться как перевозчик
                <ArrowRight size={16} />
              </a>
              <a className="btn btn-secondary" href="/account?mode=login">
                Уже есть аккаунт · Войти
              </a>
            </div>
          </div>
        ) : data && showingLanding ? (
          /* ================= ЭКРАН УСЛОВИЙ РАЗМЕЩЕНИЯ (СКРИНШОТ 4) ================= */
          <>
            {!hasProfile && <details open={tab === "monitor"} className="carrier-panel"><summary style={{cursor:"pointer",fontWeight:700}}>ГЛОНАСС · Подключение автопарка</summary><FleetMonitor role="carrier" /></details>}
            <section className="partner-hero">
              <div>
                <div className="eyebrow hero-eyebrow">
                  <span />
                  TP · ПОДПИСКА ДЛЯ ПЕРЕВОЗЧИКОВ
                </div>
                <h1>
                  Ваш автопарк в базе TransPort.
                  <br />
                  Прямые заказы без комиссий.
                </h1>
                <p>
                  Разместите компанию, фотографии автобусов и прямые контакты за фиксированную
                  подписку <b>{money(tariffPrice)} / мес</b>. Все деньги за рейсы вы получаете
                  напрямую от заказчиков.
                  {data.promo.available && (
                    <>
                      {" "}
                      Сейчас действует акция: первым {data.promo.limit} компаниям —{" "}
                      <b>{data.promo.months} месяца бесплатно</b> (осталось {data.promo.remaining}).
                    </>
                  )}
                </p>
                <div className="partner-actions">
                  <button
                    type="button"
                    className="btn btn-lime"
                    onClick={() => setCompanyModalOpen(true)}
                  >
                    {hasProfile
                      ? "Редактировать анкету компании"
                      : `Заполнить анкету компании`}
                    <ArrowUpRight size={16} />
                  </button>
                  {hasProfile && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setShowConditions(false)}
                    >
                      <BusFront size={15} />
                      Перейти в мой кабинет
                    </button>
                  )}
                </div>
              </div>
              <img
                src={DEFAULT_BUS_PHOTO}
                alt="Туристический автобус на маршруте"
              />
            </section>

            <div className="partner-pricing-showcase">
              <div className="pricing-highlight-card">
                <span className="eyebrow dark-eyebrow">
                  <Sparkles size={13} />
                  ЕДИНЫЙ ТАРИФ ПАРТНЁРА
                </span>
                <div className="pricing-big-row">
                  <strong>{money(tariffPrice)}</strong>
                  <span>/ месяц за компанию</span>
                </div>
                {data.promo.available && (
                  <div className="carrier-landing-promo-pill">
                    <Sparkles size={14} />
                    Первые {data.promo.limit} компаний — {data.promo.months} месяца за 0 ₽ (осталось{" "}
                    {data.promo.remaining})
                  </div>
                )}
                <ul className="pricing-perks">
                  <li>
                    <Check size={15} />
                    Несколько автобусов, микроавтобусов и минивэнов в одном кабинете с загрузкой до
                    5 фото на машину
                  </li>
                  <li>
                    <Check size={15} />
                    Самостоятельный выбор городов выезда, удобств, корпоративной развозки и допуска
                    к перевозке детей (ОПГД)
                  </li>
                  <li>
                    <Check size={15} />
                    Собственный личный кабинет с календарём занятости, биржей тендеров и чатами
                    сделок
                  </li>
                  <li>
                    <Check size={15} />
                    <b>0% комиссии с заказов</b> — прямые звонки и расчёты с заказчиками без
                    посредников
                  </li>
                  <li>
                    <Check size={15} />
                    Срок подписки или бесплатного периода начинается только после проверки и
                    публикации вашей компании
                  </li>
                </ul>
                <Button type="button" onClick={() => setCompanyModalOpen(true)}>
                  {hasProfile ? "Открыть анкету компании" : "Заполнить анкету компании"}
                  <ArrowRight size={16} />
                </Button>
              </div>

              <div className="benefit-grid partner-steps-column">
                {[
                  [
                    <BusFront key="b" />,
                    "01",
                    "Заполните анкету и добавьте автопарк",
                    "Укажите реквизиты компании, лицензию, города выезда, загрузите фотографии и добавьте все машины вашего автопарка.",
                  ],
                  [
                    <CreditCard key="c" />,
                    "02",
                    data.promo.available
                      ? `Активируйте ${data.promo.months} мес. бесплатно или подписку ${money(tariffPrice)}/мес`
                      : `Оформите подписку ${money(tariffPrice)}/мес`,
                    "Отсчёт срока размещения начнётся только после модерации и появления карточки в каталоге.",
                  ],
                  [
                    <ShieldCheck key="s" />,
                    "03",
                    "Принимайте прямые заказы в своём кабинете",
                    "Заказчики звонят вам напрямую, пишут в чаты сделок и оставляют тендеры на бирже заказов — без комиссии.",
                  ],
                ].map(([icon, n, title, desc]) => (
                  <article className="benefit-card" key={String(n)}>
                    <div>
                      {icon}
                      <small>{n}</small>
                    </div>
                    <h3>{title}</h3>
                    <p>{desc}</p>
                  </article>
                ))}
              </div>
            </div>
          </>
        ) : data && data.profile ? (
          /* ================= СОБСТВЕННЫЙ КАБИНЕТ ПЕРЕВОЗЧИКА (СКРИНШОТ 5) ================= */
          <>
            <div className="page-intro intro-with-action">
              <div>
                <span className="eyebrow dark-eyebrow">
                  <span className="tiny-dot" />
                  КАБИНЕТ ПАРТНЁРА · TP
                </span>
                <h1>Кабинет перевозчика</h1>
                <p>
                  <b>{data.profile.companyName}</b> — управляйте анкетой компании, автомобилями в
                  автопарке, городами, подпиской и входящими заявками.
                </p>
              </div>
              <div className="partner-header-buttons">
                <Button secondary type="button" onClick={() => setShowConditions(true)}>
                  Витрина условий
                </Button>
                <Button secondary type="button" onClick={() => setTab("subscription")}>
                  <CreditCard size={16} />
                  Подписка · {money(tariffPrice)}/мес
                </Button>
                <Button type="button" onClick={() => setVehicleModal("create")}>
                  <Plus size={16} />
                  Добавить транспорт
                </Button>
              </div>
            </div>

            {/* Умный баннер статуса публикации и подписки */}
            <div
              className={`subscription-status-banner ${
                data.profile.status === "approved" && data.paid ? "is-active" : "is-unpaid"
              }`}
            >
              <div>
                <strong>
                  {data.profile.status === "approved"
                    ? `Компания опубликована в каталоге${subUntilText ? ` · Подписка активна до ${subUntilText}` : ""}`
                    : data.profile.status === "pending_review"
                      ? "Анкета отправлена и находится на проверке у модератора"
                      : !data.paid
                        ? data.promo.available
                          ? `Анкета заполнена · Доступно бесплатное размещение на ${data.promo.months} мес.`
                          : `Подписка не активирована · Тариф размещения ${money(tariffPrice)} / месяц`
                        : "Подписка активирована · Отправьте анкету на проверку для публикации в каталоге"}
                </strong>
                <p>
                  {data.profile.status === "approved"
                    ? "Заказчики видят ваш автопарк, фотографии, прямые контакты и могут отправлять заявки без комиссии."
                    : data.profile.status === "pending_review"
                      ? "Сотрудники TransPort проверяют документы и данные компании — обычно в течение 3 рабочих дней. После одобрения карточка появится в каталоге и начнётся отсчёт срока размещения."
                      : !data.paid
                        ? data.promo.available
                          ? `Активируйте бесплатный период по ИНН (осталось ${data.promo.remaining} мест) или оплатите подписку во вкладке «Подписка и счета».`
                          : "Оформите ежемесячную подписку во вкладке «Подписка и счета», чтобы отправить компанию на публикацию."
                        : data.vehicles.length
                          ? "Все данные заполнены. Нажмите кнопку справа — модератор проверит анкету и опубликует вашу компанию."
                          : "Добавьте хотя бы один автомобиль в автопарк, после чего сможете отправить анкету на публикацию."}
                </p>
              </div>
              {data.profile.status === "approved" ? (
                <a className="btn btn-lime" href="/">
                  Смотреть в каталоге
                  <ArrowUpRight size={15} />
                </a>
              ) : !data.paid ? (
                <Button type="button" onClick={() => setTab("subscription")}>
                  {data.promo.available
                    ? `Активировать ${data.promo.months} мес. бесплатно`
                    : `Оплатить ${money(tariffPrice)}`}
                  <ArrowRight size={15} />
                </Button>
              ) : data.profile.status === "pending_review" ? (
                <span className="status status-pending" style={{ padding: "8px 14px" }}>
                  <i /> На проверке
                </span>
              ) : (
                <Button
                  type="button"
                  busy={busy}
                  disabled={!data.vehicles.length}
                  onClick={() => void call("/api/carrier/onboarding", { action: "submit" })}
                >
                  <Send size={15} />
                  Отправить на проверку
                </Button>
              )}
            </div>

            {/* Разделы перевозчика */}
            <div className="tabs partner-tabs">
              <button
                type="button"
                className={tab === "fleet" ? "active" : ""}
                onClick={() => setTab("fleet")}
              >
                <BusFront size={16} />
                Мой автопарк и профиль <small>{data.vehicles.length}</small>
              </button>
              <button type="button" className={tab==="dispatch"?"active":""} onClick={()=>setTab("dispatch")}><ClipboardList size={16}/> Диспетчерская</button>
<button type="button" className={tab === "monitor" ? "fm-tab active" : "fm-tab"} onClick={() => setTab("monitor")}><MapPin size={16} /> ГЛОНАСС и рейсы</button>
              <button
                type="button"
                className={tab === "subscription" ? "active" : ""}
                onClick={() => setTab("subscription")}
              >
                <CreditCard size={16} />
                Подписка и счета <small>{data.payments.length}</small>
              </button>
              <button
                type="button"
                className={tab === "tenders" ? "active" : ""}
                onClick={() => { setBoardMode("all"); setTab("tenders"); }}
              >
                <Megaphone size={16} />
                Биржа заказов (Тендеры) <small>{tendersCount}</small>
              </button>
              <button
                type="button"
                className={tab === "orders" ? "active" : ""}
                onClick={() => setTab("orders")}
              >
                <ClipboardList size={16} />
                Входящие чаты <small>{ordersCount}</small>
              </button>
              <button
                type="button"
                className={tab === "analytics" ? "active" : ""}
                onClick={() => setTab("analytics")}
              >
                <BarChart3 size={16} />
                Аналитика карточки
              </button>
            </div>

            {tab==="dispatch"?<Dispatch role="carrier" board={id=>{window.location.hash="tender-"+id;setBoardMode("all");setTab("tenders")}}/>:tab === "monitor" ? <FleetMonitor role="carrier" order={dispatchOrder} /> : tab === "subscription" ? (
              <SubscriptionTab user={user} data={data} busy={busy} onCall={call} />
            ) : tab === "tenders" ? (
              <TendersTab key={boardMode} initialMode={boardMode} data={data} onCountChange={setTendersCount} onNotify={notify} />
            ) : tab === "orders" ? (
              <OrdersTab onDispatch={(id)=>{setDispatchOrder(id);setTab("monitor");window.requestAnimationFrame(()=>document.getElementById("fleet-monitoring")?.scrollIntoView())}} data={data} onCountChange={setOrdersCount} onNotify={notify} />
            ) : tab === "analytics" ? (
              <CarrierAnalyticsTab onOpenCalendar={() => setCalendarModalOpen(true)} />
            ) : (
              /* ================= ВКЛАДКА «МОЙ АВТОПАРК И ПРОФИЛЬ» ================= */
              <div className="carrier-fleet-section">
                <nav className="carrier-shortcuts" aria-label="Инструменты перевозчика">
                  <button type="button" onClick={() => setTab("monitor")}>
                    <MapPin size={20} /><span>Машины на карте<small>Заявки и ГЛОНАСС</small></span>
                  </button>
                  <button type="button" onClick={() => { setBoardMode("all"); setTab("tenders"); }}>
                    <BusFront size={20} /><span>Обратный рейс<small>Радар спроса и публикация</small></span>
                  </button>
                  <button type="button" onClick={() => { setBoardMode("private"); setTab("tenders"); }}>
                    <ClipboardList size={20} /><span>Закрытые тендеры<small>Мои приглашения</small></span>
                  </button>
                  <button type="button" onClick={() => { setBoardMode("prices"); setTab("tenders"); }}>
                    <BarChart3 size={20} /><span>Цены на маршрутах<small>Статистика за 90 дней</small></span>
                  </button>
                </nav>
                {/* Карточка компании */}
                <div className="fleet-card carrier-company-overview">
                  <img
                    src={
                      data.vehicles[0]?.photos?.[0] ||
                      data.vehicles[0]?.photoUrl ||
                      DEFAULT_BUS_PHOTO
                    }
                    alt={data.profile.companyName}
                  />
                  <div>
                    <span className={`status ${profileStatusMeta.cls}`}>
                      <i />
                      {profileStatusMeta.text}
                    </span>
                    <h3>{data.profile.companyName}</h3>
                    <p>
                      ИНН {data.profile.inn} · Лицензия {data.profile.licenseNumber} · Стаж:{" "}
                      <b>
                        {data.profile.experienceYears}{" "}
                        {plural(data.profile.experienceYears, ["год", "года", "лет"])}
                      </b>{" "}
                      · Автопарк:{" "}
                      <b>
                        {data.vehicles.length}{" "}
                        {plural(data.vehicles.length, ["единица", "единицы", "единиц"])}
                      </b>
                    </p>
                    <p className="carrier-company-contacts">
                      <span>
                        <Phone size={13} /> {data.profile.phone}
                      </span>
                      {data.profile.contactEmail && <span>· {data.profile.contactEmail}</span>}
                      {data.profile.website && <span>· {data.profile.website}</span>}
                    </p>
                    {data.vehicles.length > 0 && (
                      <strong>
                        от {money(Math.min(...data.vehicles.map((v) => v.pricePerDay)))}
                      </strong>
                    )}
                    {data.profile.childrenAllowed && (
                      <p className="fleet-children-line">
                        <Baby size={14} style={{ display: "inline", marginRight: 5 }} />
                        Допуск к перевозке детей (ОПГД по ПП № 1527)
                        {data.profile.gaiNotificationSupport
                          ? " · Подача уведомления в ГАИ под ключ"
                          : ""}
                      </p>
                    )}
                    {data.profile.corporateShuttle && (
                      <p className="fleet-children-line">
                        <UsersRound size={14} style={{ display: "inline", marginRight: 5 }} />
                        Корпоративная развозка сотрудников
                      </p>
                    )}
                    <div className="carrier-cities-chips">
                      <MapPin size={14} />
                      {data.profile.cities?.length ? (
                        data.profile.cities.map((city) => (
                          <span className="carrier-city-chip" key={city}>
                            {city}
                          </span>
                        ))
                      ) : (
                        <span className="carrier-muted">Города выезда не указаны</span>
                      )}
                    </div>
                    {data.profile.amenities?.length > 0 && (
                      <div className="carrier-amenities-chips">
                        {data.profile.amenities.map((a) => (
                          <span key={a}>{AMENITIES[a] || a}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="fleet-card-buttons">
                    <Button secondary type="button" onClick={() => setCompanyModalOpen(true)}>
                      <Pencil size={14} />
                      Редактировать анкету
                    </Button>
                    <Button secondary type="button" onClick={() => setCalendarModalOpen(true)}>
                      <CalendarDays size={14} />
                      Календарь занятости
                      {data.profile.unavailableDates?.length > 0
                        ? ` (${data.profile.unavailableDates.length})`
                        : ""}
                    </Button>
                  </div>
                </div>

                {/* Список всех машин в автопарке */}
                <div className="carrier-vehicles-header">
                  <div>
                    <h2>
                      <Building2 size={18} />
                      Транспорт в вашем автопарке ({data.vehicles.length})
                    </h2>
                    <p className="carrier-muted">
                      Добавляйте все автобусы, микроавтобусы и минивэны вашей компании — их фотографии
                      и вместимость автоматически обновляются в каталоге.
                    </p>
                  </div>
                  <Button type="button" onClick={() => setVehicleModal("create")}>
                    <Plus size={15} />
                    Добавить транспорт
                  </Button>
                </div>

                {data.vehicles.length ? (
                  <div className="carrier-fleet-grid">
                    {data.vehicles.map((v) => {
                      const cover = v.photos?.[0] || v.photoUrl || DEFAULT_BUS_PHOTO;
                      const photoCount = (v.photos?.length || (v.photoUrl ? 1 : 0));
                      return (
                        <article className="carrier-fleet-item" key={v.id}>
                          <div className="carrier-fleet-photo">
                            <img src={cover} alt={v.model} />
                            <FleetVehicleCardBadge kind={v.kind} />
                            {photoCount > 1 && (
                              <span className="carrier-photo-count">{photoCount} фото</span>
                            )}
                          </div>
                          <div className="carrier-fleet-body">
                            <h4>{v.model}</h4>
                            <p>
                              {v.kind === "bus" ? `${BUS_CLASSES[v.busClass]} · ` : ""}
                              {KINDS[v.kind] || "Автобус"} · {v.seats}{" "}
                              {plural(v.seats, ["место", "места", "мест"])} · {v.year} г.
                            </p>
                            <div className="carrier-fleet-bottom">
                              <strong>от {money(v.pricePerDay)}</strong>
                              <div className="carrier-fleet-actions">
                                <button
                                  type="button"
                                  className="carrier-icon-btn"
                                  title="Редактировать"
                                  onClick={() => setVehicleModal(v)}
                                >
                                  <Pencil size={15} />
                                  <span>Изменить</span>
                                </button>
                                <button
                                  type="button"
                                  className="carrier-icon-btn danger"
                                  title="Удалить"
                                  disabled={busy}
                                  onClick={() => void deleteVehicle(v)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                    <button
                      type="button"
                      className="carrier-add-vehicle-tile"
                      onClick={() => setVehicleModal("create")}
                    >
                      <Plus size={26} />
                      <strong>Добавить ещё транспорт</strong>
                      <span>Автобус, микроавтобус или минивэн</span>
                    </button>
                  </div>
                ) : (
                  <div className="carrier-panel carrier-empty-box">
                    <BusFront size={30} />
                    <h3>В автопарке пока нет транспорта</h3>
                    <p>Добавьте хотя бы одну машину с фотографиями, чтобы опубликовать компанию.</p>
                    <Button type="button" onClick={() => setVehicleModal("create")}>
                      <Plus size={16} />
                      Добавить первый транспорт
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : null}
      </main>

      <footer className="site-footer">
        <div className="container footer-base">
          <span>© 2026 TransPort (TP) · Кабинет перевозчика</span>
          <a href="/privacy">Политика конфиденциальности</a>
        </div>
      </footer>

      {/* Модалки */}
      {companyModalOpen && user && data && (
        <CompanyFormModal
          user={user}
          editing={data.profile}
          hasVehicles={data.vehicles.length > 0}
          onClose={() => setCompanyModalOpen(false)}
          onSaved={async (msg, goSub) => {
            await refresh();
            setShowConditions(false);
            if (goSub && !data.paid) setTab("subscription");
            notify(msg);
          }}
        />
      )}

      {vehicleModal && (
        <VehicleModal
          editing={vehicleModal === "create" ? null : vehicleModal}
          onClose={() => setVehicleModal(null)}
          onSaved={async (msg) => {
            await refresh();
            notify(vehicleModal==="create"?msg+" Заявка на подключение ТС отправлена владельцу. Укажите госномер в разделе «ГЛОНАСС и рейсы».":msg);
          }}
        />
      )}

      {calendarModalOpen && data?.profile && (
        <AvailabilityCalendarModal
          initialDates={data.profile.unavailableDates || []}
          onClose={() => setCalendarModalOpen(false)}
          onSaved={async (msg) => {
            await refresh();
            notify(msg);
          }}
        />
      )}
    </div>
  );
}

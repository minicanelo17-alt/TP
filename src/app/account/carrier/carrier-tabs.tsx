"use client";
import Returns from "@/components/Returns";
import {Documents,Prices} from "@/components/Operations";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Baby,
  BusFront,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  CreditCard,
  Megaphone,
  MessageSquareText,
  Phone,
  RefreshCw,
  Send,
  Sparkles,
  UsersRound,
  Crown,
} from "lucide-react";
import type { PublicUser } from "@/lib/auth";
import { STATUS, dateText, money, normalizeCityKey } from "@/lib/types";
import { Button, Field, Modal, Notice } from "@/components/ui";
import { AttachmentList, FilePicker, PickedFiles } from "@/components/DealFiles";
import { PLANS, PLAN_IDS } from "@/lib/plans";
import type {
  CarrierOrderItem,
  OnboardingData,
  TenderItem,
} from "./carrier-types";

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function AvailabilityCalendarModal({
  initialDates,
  onClose,
  onSaved,
}: {
  initialDates: string[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [dates, setDates] = useState<string[]>(initialDates);
  const [month, setMonth] = useState(() => new Date());
  const [booked, setBooked] = useState<Record<string, string[]>>({});

  // Dates of accepted deals, so the carrier sees where the fleet is already working.
  useEffect(() => {
    let alive = true;
    fetch("/api/carrier/orders", { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as { orders: CarrierOrderItem[] }).orders : []))
      .then((orders) => {
        if (!alive) return;
        const map: Record<string, string[]> = {};
        for (const o of orders) {
          if (!["approved", "paid", "completed"].includes(o.status)) continue;
          (map[o.tripDate] ||= []).push(`TP-${String(o.id).padStart(4, "0")} ${o.origin} → ${o.destination}`);
        }
        setBooked(map);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = dateKey(new Date());

  const toggleDate = (key: string) => {
    setDates((prev) =>
      prev.includes(key) ? prev.filter((d) => d !== key) : [...prev, key].sort(),
    );
  };

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/carrier/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unavailableDates", dates }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось сохранить календарь.");
      await onSaved("Календарь занятости обновлён.");
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка сохранения.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Календарь занятости автопарка"
      subtitle="Отметьте даты, когда все машины заняты — в эти дни карточка не будет показываться в поиске."
      onClose={() => !busy && onClose()}
    >
      <div className="carrier-cal-wrap">
        <div className="calendar-title">
          <button
            type="button"
            className="icon-button"
            aria-label="Предыдущий месяц"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            <ChevronLeft size={17} />
          </button>
          <b>
            {month
              .toLocaleDateString("ru-RU", { month: "long", year: "numeric" })
              .replace(" г.", "")}
          </b>
          <button
            type="button"
            className="icon-button"
            aria-label="Следующий месяц"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="calendar-grid">
          {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => (
            <small key={d}>{d}</small>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={`empty-${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const key = dateKey(new Date(month.getFullYear(), month.getMonth(), i + 1));
            const blocked = dates.includes(key);
            const deals = booked[key];
            return (
              <button
                type="button"
                key={key}
                disabled={key < today}
                className={`${blocked ? "selected" : ""} ${deals ? "has-deal" : ""}`.trim()}
                title={deals ? `Заказы: ${deals.join("; ")}` : blocked ? "Занято — карточка скрыта в поиске" : "Свободно"}
                onClick={() => toggleDate(key)}
              >
                {i + 1}
                {deals && <i className="cal-deal-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <div className="cal-legend">
          <span><i className="cal-legend-busy" /> занято — скрыто в поиске</span>
          <span><i className="cal-legend-deal" /> есть принятый заказ</span>
        </div>
        <p className="carrier-muted" style={{ marginTop: 8 }}>
          Отмечено занятых дат: <strong>{dates.filter((d) => d >= today).length}</strong>. В эти дни заказчики не увидят вашу карточку в поиске и не смогут отправить заявку на эту дату.
          {Object.keys(booked).some((d) => d >= today && !dates.includes(d)) && (
            <button type="button" className="cal-inline-link" onClick={() => setDates((prev) => [...new Set([...prev, ...Object.keys(booked).filter((d) => d >= today)])].sort())}>
              Отметить занятыми даты принятых заказов
            </button>
          )}
        </p>
        {error && <Notice error>{error}</Notice>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
          {dates.length > 0 && (
            <Button secondary type="button" onClick={() => setDates([])}>
              Очистить всё
            </Button>
          )}
          <Button type="button" busy={busy} onClick={() => void save()}>
            <Check size={15} />
            Сохранить календарь
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Three placement plans with prices and benefits; in upgrade mode only higher plans can be bought. */
function PlanCards({ data, busy, onCall, upgrade = false }: {
  data: OnboardingData;
  busy: boolean;
  onCall: (url: string, fields?: Record<string, unknown>, customMsg?: string) => Promise<void>;
  upgrade?: boolean;
}) {
  const currentRank = data.plan ? PLANS[data.plan].rank : -1;
  return (
    <div className="plan-grid">
      {PLAN_IDS.map((id) => {
        const plan = PLANS[id];
        const current = data.paid && data.plan === id;
        const locked = upgrade && plan.rank <= currentRank;
        return (
          <div key={id} className={`plan-card plan-card-${id}${current ? " is-current" : ""}`}>
            {id === "business" && <span className="plan-card-flag">Популярный</span>}
            <div className="plan-card-name">{plan.name}</div>
            <div className="plan-card-price"><b>{money(data.planPrices?.[id] ?? data.priceRub)}</b><span>/ мес</span></div>
            <p className="plan-card-tagline">{plan.tagline}</p>
            <ul>{plan.features.map((f) => <li key={f}><Check size={13} /> {f}</li>)}</ul>
            {current ? (
              <span className="plan-card-current"><CircleCheck size={14} /> Ваш тариф</span>
            ) : locked ? null : (
              <Button className="plan-payment" type="button" busy={busy} secondary={id === "base"} disabled={!data.configured}
                title={data.configured ? undefined : "Онлайн-оплата временно недоступна"}
                onClick={() => void onCall("/api/carrier/payment", { plan: id })}>
                <span>{upgrade ? "Перейти" : "Оплатить"} через ЮKassa</span>
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function SubscriptionTab({
  user,
  data,
  busy,
  onCall,
}: {
  user: PublicUser;
  data: OnboardingData;
  busy: boolean;
  onCall: (url: string, fields?: Record<string, unknown>, customMsg?: string) => Promise<void>;
}) {
  const [inn, setInn] = useState(data.profile?.inn || user.inn || "");

  const payStatusLabel: Record<string, string> = {
    succeeded: "Активно",
    pending: "Ожидает оплаты",
    canceled: "Отменено",
  };

  return (
    <div className="carrier-tab-stack">
      <div className="carrier-panel">
        <div className="carrier-panel-heading">
          <span className="carrier-panel-icon">
            <CreditCard size={22} />
          </span>
          <div>
            <span className="auth-overline">РАЗМЕЩЕНИЕ В КАТАЛОГЕ</span>
            <h2>
              {data.paid
                ? data.accessType === "promo" || data.accessType === "grant"
                  ? `Бесплатный период активирован · тариф «${PLANS[data.plan ?? "business"].name}»`
                  : `Тариф «${PLANS[data.plan ?? "base"].name}» активен`
                : `Тариф партнёра — ${data.price}`}
            </h2>
          </div>
        </div>

        {data.paid ? (
          <div className="carrier-sub-active-box">
            <p>
              {data.periodEndsAt
                ? `Действует до ${new Date(data.periodEndsAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}.`
                : `${data.accessType === "promo" || data.accessType === "grant" ? `Бесплатный период (${data.accessMonths || 1} мес.)` : "Оплаченный месяц"} начнёт отсчёт автоматически сразу после одобрения и публикации вашей компании в каталоге.`}
            </p>
            <span className="carrier-paid">
              <CircleCheck size={16} />
              {data.accessType === "promo" ? "Акционное размещение · 0 ₽" : data.accessType === "grant" ? "Бесплатно от TransPort · 0 ₽" : "Оплата подтверждена"}
            </span>
          </div>
        ) : (
          <div className="carrier-sub-options">
            {data.promo.available && (
              <form
                className="carrier-promo-card"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  void onCall(
                    "/api/carrier/promotion",
                    { inn },
                    `Бесплатные ${data.promo.months} месяца активированы! Теперь отправьте анкету на проверку.`,
                  );
                }}
              >
                <div className="carrier-promo-badge">
                  <Sparkles size={14} /> Специальная акция для первых компаний
                </div>
                <h3>
                  Первые {data.promo.limit} компаний — {data.promo.months} месяца бесплатно
                </h3>
                <p>
                  Осталось <strong>{data.promo.remaining}</strong>{" "}
                  {data.promo.remaining === 1 ? "место" : "мест"}. Одно бесплатное место на один ИНН.
                  Отсчёт срока начнётся только после публикации компании.
                </p>
                <div className="carrier-promo-controls">
                  <input
                    value={inn}
                    onChange={(e) => setInn(e.target.value)}
                    inputMode="numeric"
                    pattern="[0-9]{10}|[0-9]{12}"
                    maxLength={12}
                    placeholder="ИНН компании или ИП (10 или 12 цифр)"
                    required
                  />
                  <Button type="submit" busy={busy}>
                    Активировать бесплатно
                    <ArrowRight size={15} />
                  </Button>
                </div>
              </form>
            )}

            <div className="carrier-pay-card">
              <h3>Ежемесячная подписка · {money(data.priceRub)} / мес</h3>
              <p>
                0% комиссии с заказов, прямые звонки и чаты с заказчиками, доступ к бирже тендеров и
                размещение всех машин вашего автопарка.
              </p>
              {data.paymentStatus === "pending" && (
                <div className="carrier-alert">
                  <RefreshCw size={16} /> Ожидаем подтверждения платежа от ЮKassa. Статус обновится автоматически.
                </div>
              )}
              <PlanCards data={data} busy={busy} onCall={onCall} />
              {data.configured ? (
                <>
                <p style={{ margin: "8px 0 0", fontSize: 12, color: "#9fb9a6" }}>
                  Оплачивая, вы принимаете условия <a href="/offer" target="_blank" rel="noopener" style={{ color: "#a6ff6b", textDecoration: "underline" }}>оферты</a>. Срок размещения начнётся после проверки и публикации карточки.
                </p></>
              ) : (
                <div className="carrier-alert">
                  <CircleAlert size={16} /> Онлайн-оплата временно недоступна. Напишите нам через «Помощь и поддержка», и мы поможем оформить размещение.
                  {data.promo.available
                    ? " Воспользуйтесь бесплатным периодом выше."
                    : ""}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {data.paid && data.plan !== "premium" && (
        <div className="carrier-panel">
          <div className="carrier-panel-heading">
            <span className="carrier-panel-icon"><Crown size={22} /></span>
            <div>
              <span className="auth-overline">ВАШ ТАРИФ · {PLANS[data.plan ?? "base"].name.toUpperCase()}</span>
              <h2>Получайте больше заявок</h2>
            </div>
          </div>
          <PlanCards data={data} busy={busy} onCall={onCall} upgrade />
        </div>
      )}

      <div className="carrier-panel">
        <div className="carrier-panel-heading">
          <div>
            <span className="auth-overline">ИСТОРИЯ</span>
            <h2>Платежи и активации ({data.payments.length})</h2>
          </div>
        </div>
        {data.payments.length ? (
          <div className="carrier-payments-list">
            {data.payments.map((p) => (
              <div className="carrier-payment-row" key={p.id}>
                <div>
                  <strong>
                    {p.source === "promo" || p.source === "grant"
                      ? `Бесплатный период${p.source === "grant" ? " от TransPort" : ""} (${p.periodMonths} мес.)`
                      : `Подписка TransPort (${p.periodMonths} мес.)`}
                  </strong>
                  <small>
                    Оформлено: {new Date(p.createdAt).toLocaleDateString("ru-RU")}
                    {p.periodEndsAt
                      ? ` · действует до ${new Date(p.periodEndsAt).toLocaleDateString("ru-RU")}`
                      : " · срок начнётся после публикации"}
                  </small>
                </div>
                <div className="carrier-payment-right">
                  <strong>{p.amountRub === 0 ? "0 ₽" : money(p.amountRub)}</strong>
                  <span className={`status status-${p.status === "succeeded" ? "paid" : p.status === "pending" ? "pending" : "cancelled"}`}>
                    <i />
                    {payStatusLabel[p.status] || p.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="carrier-muted">Пока нет оформленных платежей или промо-активаций.</p>
        )}
      </div>
    </div>
  );
}

export function TendersTab({
  initialMode = "all",
  data,
  onCountChange,
  onNotify,
}: {
  initialMode?: "all" | "private" | "prices";
  data: OnboardingData;
  onCountChange: (count: number) => void;
  onNotify: (message: string, isError?: boolean) => void;
}) {
  type Leg=Pick<TenderItem,"id"|"origin"|"destination"|"tripDate"|"tripTime">;
  const [openedAt]=useState(Date.now);
  const [legs,setLegs]=useState<Leg[]>([]);
  const [tenders, setTenders] = useState<TenderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyMyCities, setOnlyMyCities] = useState(false);
  const [openOfferId, setOpenOfferId] = useState<number | null>(null);
  const [alerts, setAlerts] = useState(data.profile?.notifyTenders !== false);
  const alertsIncluded = PLANS[data.plan ?? "base"].tenderAlerts;
  async function toggleAlerts(enabled: boolean) {
    setAlerts(enabled);
    try {
      const response = await fetch("/api/carrier/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "notifyTenders", enabled }) });
      if (!response.ok) throw new Error();
      onNotify(enabled ? "Будем присылать новые заявки в ваших городах на почту." : "Письма о новых заявках отключены.");
    } catch {
      setAlerts(!enabled);
      onNotify("Не удалось сохранить настройку.", true);
    }
  }
  const [price, setPrice] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/carrier/tenders", { cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить биржу заказов.");
    const payload = await response.json() as { tenders: TenderItem[];trips:Leg[] };
    setLegs(payload.trips);
    setTenders(payload.tenders);
    onCountChange(payload.tenders.length);
  }, [onCountChange]);

  useEffect(() => {
    load()
      .catch(() => onNotify("Не удалось загрузить биржу заказов.", true))
      .finally(() => setLoading(false));
  }, [load, onNotify]);

  const myCitiesSet = new Set(
    (data.profile?.cities || []).map((c) => normalizeCityKey(c)).filter(Boolean),
  );

  const [from,setFrom]=useState(""),[to,setTo]=useState(""),[after,setAfter]=useState(""),[seats,setSeats]=useState(""),[privateOnly,setPrivate]=useState(initialMode === "private");
  const reverse=(t:Leg)=>{
    setFrom(normalizeCityKey(t.destination));setTo(normalizeCityKey(t.origin));
    setAfter(t.tripDate?t.tripDate+"T"+t.tripTime.slice(0,5):"");setOnlyMyCities(false);setPrivate(false);
  };
  const matches=tenders.filter(t=>(!privateOnly||t.privateTender)&&(!from||normalizeCityKey(t.origin)===normalizeCityKey(from))&&(!to||normalizeCityKey(t.destination)===normalizeCityKey(to))&&(!after||(!!t.tripDate&&t.tripDate+"T"+t.tripTime>=after&&Date.parse(t.tripDate+"T"+t.tripTime.slice(0,5)+":00+03:00")>openedAt))&&(!seats||t.passengers<=Number(seats)));
  const visibleTenders = onlyMyCities && myCitiesSet.size > 0
    ? matches.filter((t) => {
        const o = normalizeCityKey(t.origin);
        const d = normalizeCityKey(t.destination);
        return myCitiesSet.has(o) || myCitiesSet.has(d);
      })
    : matches;

  useEffect(()=>{if(!loading&&/^#tender-\d+$/.test(location.hash)){const card=document.getElementById(location.hash.slice(1));if(card)card.scrollIntoView({block:"center"});else onNotify("Заявка уже недоступна или вне списка биржи.",true);history.replaceState(null,"",location.pathname+location.search)}},[loading,onNotify]);
  const startOffer = (t: TenderItem) => {
    const firstVehicle = data.vehicles[0];
    setOpenOfferId(t.id);
    setPrice(String(t.myOffer?.price || t.targetBudget || firstVehicle?.pricePerDay || 35000));
    setVehicle(
      t.myOffer?.vehicleProposed ||
        (firstVehicle ? `${firstVehicle.model} (${firstVehicle.seats} мест, ${firstVehicle.year} г.)` : ""),
    );
    setComment(t.myOffer?.comment || "");
  };

  async function submitOffer(event: FormEvent, tenderId: number) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/carrier/tenders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenderId,
          price: Number(price),
          vehicleProposed: vehicle.trim(),
          comment: comment.trim(),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось отправить отклик.");
      setOpenOfferId(null);
      await load();
      onNotify("Ваше предложение отправлено заказчику!");
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : "Ошибка отправки.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="carrier-tab-stack">
      {initialMode==="all"&&<Returns vehicles={data.vehicles} legs={legs}/>}
      <Prices initiallyOpen={initialMode === "prices"}/>
      <div className="tp-tool"><div className="tp-content">
      <div className="tp-line"><b>Найти заказ на обратный путь</b><button type="button" onClick={()=>{setFrom("");setTo("");setSeats("");setAfter("");setPrivate(false);setOnlyMyCities(false)}}>Сбросить</button></div>
      <p>Укажите, где и когда освободится автобус. «Найти обратный» меняет города местами. Уточните время освобождения после высадки. Поиск по 500 последним заявкам с приоритетом приглашений.</p>
      <div className="tp-grid">
      {legs.length>0 && <label>Из своего заказа<select value="" onChange={e=>{const trip=legs.find(l=>l.id===Number(e.target.value));if(trip)reverse(trip)}}><option value="">Заполнить маршрут</option>{legs.map(l=><option key={l.id} value={l.id}>№{l.id} · {l.tripDate} · {l.origin} → {l.destination}</option>)}</select></label>}
      <label>Город высадки<input value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Куда возвращаетесь<input value={to} onChange={e=>setTo(e.target.value)}/></label>
      <label>Свободен с (МСК)<input type="datetime-local" value={after} onChange={e=>setAfter(e.target.value)}/></label>
      <label>Мест<input type="number" min={1} value={seats} onChange={e=>setSeats(e.target.value)}/></label></div>
      <label><input type="checkbox" checked={privateOnly} onChange={e=>setPrivate(e.target.checked)}/> Только закрытые приглашения · {tenders.filter(t=>t.privateTender).length}</label>
      <b>Подходящих заявок · {visibleTenders.length}</b>
      </div></div>
      <div className={`tender-alerts${alertsIncluded ? "" : " is-locked"}`}>
        <label className="op-switch">
          <input type="checkbox" checked={alerts && alertsIncluded} disabled={!alertsIncluded} onChange={(e) => void toggleAlerts(e.target.checked)} />
          <i aria-hidden="true" />
          <span>Присылать новые заявки в моих городах на почту</span>
        </label>
        <small>{alertsIncluded
          ? "Письмо приходит сразу после публикации заявки — откликайтесь первыми."
          : "Мгновенные письма о новых заявках доступны на тарифах «Бизнес» и «Премиум» — во вкладке «Подписка и счета»."}</small>
      </div>
      <div className="carrier-tenders-bar">
        <div>
          <h3>Открытые заявки заказчиков</h3>
          <p className="carrier-muted">
            Общие запросы от пассажиров и организаций — предложите свою цену и автобус напрямую.
          </p>
        </div>
        <div className="carrier-tenders-filters">
          <button
            type="button"
            className={!onlyMyCities ? "active" : ""}
            onClick={() => setOnlyMyCities(false)}
          >
            Все заявки ({tenders.length})
          </button>
          <button
            type="button"
            className={onlyMyCities ? "active" : ""}
            onClick={() => setOnlyMyCities(true)}
          >
            Мои города
          </button>
        </div>
      </div>

      {loading ? (
        <div className="carrier-panel">Загружаем биржу заказов…</div>
      ) : visibleTenders.length ? (
        <div className="carrier-cards-stack">
          {visibleTenders.map((t) => (
            <article id={"tender-"+t.id} className="carrier-tender-card" key={t.id}>
              <div className="carrier-tender-head">
                <div>
                  <span className="carrier-tender-num">{t.privateTender?"Закрытый тендер · ":""}Заявка № ТЗ-{String(t.id).padStart(4, "0")}</span>
                  <h4>
                    {t.origin} → {t.destination}
                  </h4>
                  <button type="button" onClick={e=>{reverse(t);e.currentTarget.closest(".carrier-tab-stack")?.scrollIntoView()}}>Найти обратный</button>
                  <div className="carrier-tender-meta">
                    <span>
                      <CalendarDays size={14} /> {t.tripDate ? dateText(t.tripDate, true) : "Дата не указана"} в {t.tripTime}
                    </span>
                    <span>
                      <UsersRound size={14} /> {t.passengers} пасс.
                    </span>
                    {t.isChildrenTrip && (
                      <span className="carrier-pill-warn">
                        <Baby size={14} /> Детская перевозка (ОПГД)
                      </span>
                    )}
                    {t.targetBudget && (
                      <span className="carrier-pill-lime">Бюджет: до {money(t.targetBudget)}</span>
                    )}
                  </div>
                </div>
                <div className="carrier-tender-side">
                  <small>Откликов: {t.offersCount}</small>
                  {t.myOffer ? (
                    <span className="carrier-paid">
                      <Check size={14} /> Вы предложили {money(t.myOffer.price)}
                    </span>
                  ) : null}
                </div>
              </div>

              {(t.organization || t.notes) && (
                <p className="carrier-tender-notes">
                  {t.organization ? <strong>{t.organization}. </strong> : null}
                  {t.notes}
                </p>
              )}

              <div className="carrier-tender-foot">
                <div className="carrier-contact-inline">
                  <span>Контакт: <b>{t.contactName}</b></span>
                  <a href={`tel:${t.phone.replace(/[^\d+]/g, "")}`}>
                    <Phone size={14} /> {t.phone}
                  </a>
                </div>
                <Button
                  type="button"
                  secondary={Boolean(t.myOffer)}
                  onClick={() => (openOfferId === t.id ? setOpenOfferId(null) : startOffer(t))}
                >
                  <Megaphone size={15} />
                  {t.myOffer ? "Изменить предложение" : "Предложить цену"}
                </Button>
              </div>

              {openOfferId === t.id && (
                <form className="carrier-offer-form" onSubmit={(e) => void submitOffer(e, t.id)}>
                  <div className="form-grid">
                    <Field label="Предлагаемый транспорт">
                      <input
                        required
                        list="carrier-own-vehicles-list"
                        value={vehicle}
                        onChange={(e) => setVehicle(e.target.value)}
                        placeholder="Например, Yutong ZK6122 (51 место)"
                      />
                    </Field>
                    <Field label="Ваша цена за поездку, ₽">
                      <input
                        type="number"
                        required
                        min={100}
                        max={50000000}
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </Field>
                    <Field label="Комментарий заказчику" full>
                      <input
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Что входит в стоимость, время подачи, условия оплаты"
                      />
                    </Field>
                  </div>
                  <datalist id="carrier-own-vehicles-list">
                    {data.vehicles.map((v) => (
                      <option key={v.id} value={`${v.model} (${v.seats} мест, ${v.year} г.)`} />
                    ))}
                  </datalist>
                  <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 10 }}>
                    <Button secondary type="button" onClick={() => setOpenOfferId(null)}>
                      Отмена
                    </Button>
                    <Button type="submit" busy={busy}>
                      <Send size={14} /> Отправить предложение
                    </Button>
                  </div>
                </form>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="carrier-panel carrier-empty-box">
          <Megaphone size={30} />
          <h3>{privateOnly && !tenders.some(t=>t.privateTender)?"Приглашений пока нет":tenders.length?"Нет совпадений":"Пока нет открытых тендеров"}</h3>
          <p>
            {privateOnly && !tenders.some(t=>t.privateTender)?"Приглашения появятся, когда заказчик выберет вашу компанию для закрытого тендера.":tenders.length?"Измените условия поиска или сбросьте фильтры.":"Здесь появятся заявки заказчиков и закрытые приглашения."}
          </p>
        </div>
      )}
    </div>
  );
}

export function OrdersTab({
  data,
  onCountChange,
  onNotify,
  onDispatch,
}: {
  onDispatch: (id:number)=>void;
  data: OnboardingData;
  onCountChange: (count: number) => void;
  onNotify: (message: string, isError?: boolean) => void;
}) {
  const [orders, setOrders] = useState<CarrierOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [showOffer, setShowOffer] = useState(false);
  const [offerAmount, setOfferAmount] = useState("");
  const [offerUrl, setOfferUrl] = useState("");
  const [offerReq, setOfferReq] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/carrier/orders", { cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить входящие заявки.");
    const payload = await response.json() as { orders: CarrierOrderItem[] };
    setOrders(payload.orders);
    onCountChange(payload.orders.length);
    setActiveId((prev) =>
      prev && payload.orders.some((o) => o.id === prev)
        ? prev
        : payload.orders[0]?.id ?? null,
    );
  }, [onCountChange]);

  useEffect(() => {
    load()
      .catch(() => onNotify("Не удалось загрузить входящие заявки.", true))
      .finally(() => setLoading(false));
  }, [load, onNotify]);

  const activeOrder = orders.find((o) => o.id === activeId) || null;

  const openOfferComposer = () => {
    if (!activeOrder) return;
    setOfferAmount(String(activeOrder.amount || data.vehicles[0]?.pricePerDay || 35000));
    setOfferUrl(data.profile?.directPaymentUrl || "");
    setOfferReq(data.profile?.paymentRequisites || "");
    setShowOffer((v) => !v);
  };

  async function sendReply(event: FormEvent) {
    event.preventDefault();
    if (!activeOrder) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("orderId", String(activeOrder.id));
      form.set("action", "message");
      form.set("body", replyText.trim());
      if (showOffer) {
        form.set("offerAmount", offerAmount.trim());
        form.set("offerPaymentUrl", offerUrl.trim());
        form.set("offerRequisites", offerReq.trim());
      }
      files.forEach((file) => form.append("files", file));
      const response = await fetch("/api/carrier/orders", { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error || (response.status === 413 ? "Файлы слишком большие для отправки. Отправьте их по одному." : "Не удалось отправить сообщение."));
      }
      setReplyText("");
      setFiles([]);
      setShowOffer(false);
      await load();
      onNotify(showOffer ? "Счёт отправлен заказчику — он получит письмо со ссылкой на сделку." : "Сообщение отправлено.");
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : "Ошибка отправки.", true);
    } finally {
      setBusy(false);
    }
  }

  async function markCompleted() {
    if (!activeOrder) return;
    setBusy(true);
    try {
      const response = await fetch("/api/carrier/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: activeOrder.id, action: "markCompleted" }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось отметить рейс.");
      await load();
      onNotify("Отлично! Заказчик получил письмо с просьбой подтвердить поездку и оценить вас.");
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : "Ошибка.", true);
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(status: "approved" | "paid" | "declined") {
    if (!activeOrder) return;
    setBusy(true);
    try {
      const response = await fetch("/api/carrier/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: activeOrder.id, action: "status", status }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось обновить статус.");
      await load();
      onNotify("Статус заявки обновлён.");
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : "Ошибка обновления.", true);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="carrier-panel">Загружаем входящие чаты и заявки…</div>;

  if (!orders.length) {
    return (
      <div className="carrier-panel carrier-empty-box">
        <MessageSquareText size={30} />
        <h3>Входящих заявок пока нет</h3>
        <p>
          Как только заказчик оставит заявку на карточке вашей компании в каталоге, она сразу
          появится здесь вместе с контактами и чатом сделки.
        </p>
      </div>
    );
  }

  return (
    <div className="carrier-inbox-layout">
      <div className="carrier-inbox-list">
        {orders.map((o) => (
          <button
            type="button"
            key={o.id}
            className={`carrier-inbox-item ${o.id === activeId ? "active" : ""}`}
            onClick={() => {
              setActiveId(o.id);
              setShowOffer(false);
              setFiles([]);
            }}
          >
            <div className="carrier-inbox-top">
              <strong>№ TP-{String(o.id).padStart(4, "0")}</strong>
              <span className={`status status-${o.status}`}>
                <i />
                {STATUS[o.status] || o.status}
              </span>
            </div>
            <div className="carrier-inbox-route">
              {o.origin} → {o.destination}
            </div>
            <small>
              {o.contactName} · {o.passengers} пасс. · {o.tripDate}
            </small>
          </button>
        ))}
      </div>

      {activeOrder && (
        <div className="carrier-chat-panel">
          <div className="carrier-chat-head">
            <div>
              <span className="carrier-tender-num">
                Сделка № TP-{String(activeOrder.id).padStart(4, "0")}
              </span>
              <h3>
                {activeOrder.origin} → {activeOrder.destination}
              </h3>
              <div className="carrier-tender-meta">
                <span>
                  <CalendarDays size={14} /> {activeOrder.tripDate} в {activeOrder.tripTime}
                </span>
                <span>
                  <UsersRound size={14} /> {activeOrder.passengers} пасс.
                </span>
                {activeOrder.amount > 0 && (
                  <span className="carrier-pill-lime">{money(activeOrder.amount)}</span>
                )}
              </div>
            </div>
            <div className="carrier-chat-contacts">
              <a className="carrier-phone-chip" href={`tel:${activeOrder.phone.replace(/[^\d+]/g, "")}`}>
                <Phone size={14} /> {activeOrder.phone}
              </a>
              <small>{activeOrder.contactName}{activeOrder.organization ? ` · ${activeOrder.organization}` : ""}</small>
            </div>
          </div>

          {activeOrder.status === "completed" ? (
            <div className="carrier-complete-banner done" role="status">
              <CircleCheck size={16} />
              <span>
                Заказчик подтвердил, что поездка состоялась
                {activeOrder.completedAt ? ` (${new Date(activeOrder.completedAt).toLocaleDateString("ru-RU")})` : ""}. Сделка завершена — заказчику предложено оценить вашу компанию.
              </span>
            </div>
          ) : (activeOrder.status === "approved" || activeOrder.status === "paid") && activeOrder.tripDayReached ? (
            activeOrder.carrierCompletedAt ? (
              <div className="carrier-complete-banner" role="status">
                <Clock3 size={16} />
                <span>Вы отметили рейс выполненным. Ждём, когда заказчик подтвердит поездку.</span>
              </div>
            ) : (
              <div className="carrier-complete-banner" role="status">
                <CalendarDays size={16} />
                <span>Поездка {activeOrder.tripDate} в {activeOrder.tripTime}. Рейс выполнен? Заказчик получит просьбу подтвердить поездку и оценить вас.</span>
                <button type="button" disabled={busy} onClick={() => void markCompleted()}>
                  <Check size={14} /> Да, рейс выполнен
                </button>
              </div>
            )
          ) : null}
          {activeOrder.customerIssueAt && activeOrder.status !== "completed" && (
            <div className="deal-paid-alert" role="alert">
              <CircleCheck size={16} />
              <span>Заказчик сообщил о проблеме с поездкой — прочитайте сообщение в чате и свяжитесь с ним.</span>
            </div>
          )}

          {activeOrder.status !== "completed" && <div className="carrier-chat-status-actions">
            <button type="button" disabled={busy} onClick={() => void changeStatus("approved")}>
              <Check size={14} /> Подтвердить заявку
            </button>
            <button type="button" disabled={busy} onClick={() => void changeStatus("paid")}>
              <CircleCheck size={14} /> Отметить оплаченной
            </button>
            <button type="button" className="danger" disabled={busy} onClick={() => void changeStatus("declined")}>
              Отклонить
            </button>
          </div>}

          {activeOrder.customerReportedPaidAt && activeOrder.status !== "paid" && (
            <div className="deal-paid-alert" role="status">
              <CircleCheck size={16} />
              <span>
                Заказчик сообщил об оплате{" "}
                {new Date(activeOrder.customerReportedPaidAt).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}.
                Проверьте поступление на счёт и нажмите «Отметить оплаченной».
              </span>
            </div>
          )}
          {activeOrder.status === "cancelled" && (
            <div className="deal-paid-alert" role="status"><CircleCheck size={16} /><span>Заказчик отменил эту заявку.</span></div>
          )}

          {(activeOrder.status==="approved"||activeOrder.status==="paid")&&!activeOrder.carrierCompletedAt&&!activeOrder.customerIssueAt&&<Button type="button" onClick={()=>onDispatch(activeOrder.id)}><BusFront size={16}/>Назначить ТС и открыть карту</Button>}
          <Documents key={activeOrder.id} order={activeOrder.id} role="carrier"/>
          <div className="carrier-chat-messages">
            {activeOrder.messages.map((m) => (
              <div key={m.id} className={`carrier-msg role-${m.senderRole}`}>
                <div className="carrier-msg-meta">
                  <b>{m.senderName}</b>
                  <span>
                    <Clock3 size={11} />{" "}
                    {new Date(m.createdAt).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}
                  </span>
                </div>
                <p>{m.body}</p>
                {m.offerAmount && (
                  <div className="deal-invoice">
                    <strong>Счёт на оплату: {money(m.offerAmount)}</strong>
                    {m.offerRequisites && <span className="deal-invoice-req">Реквизиты: {m.offerRequisites}</span>}
                    {m.offerPaymentUrl && (
                      <a className="deal-pay-link" href={m.offerPaymentUrl} target="_blank" rel="noopener noreferrer nofollow">
                        <CreditCard size={14} /> Ссылка на оплату
                      </a>
                    )}
                  </div>
                )}
                <AttachmentList files={m.attachments || []} />
              </div>
            ))}
          </div>

          <form className="carrier-chat-composer" onSubmit={(e) => void sendReply(e)}>
            {showOffer && (
              <div className="carrier-chat-offer-box">
                <div className="form-grid">
                  <Field label="Сумма к оплате, ₽">
                    <input
                      type="number"
                      min={100}
                      max={50000000}
                      value={offerAmount}
                      onChange={(e) => setOfferAmount(e.target.value)}
                    />
                  </Field>
                  <Field label="Прямая ссылка банка / СБП">
                    <input
                      type="url"
                      value={offerUrl}
                      onChange={(e) => setOfferUrl(e.target.value)}
                      placeholder="https://..."
                    />
                  </Field>
                  <Field label="Реквизиты для оплаты" full>
                    <textarea
                      value={offerReq}
                      maxLength={1500}
                      onChange={(e) => setOfferReq(e.target.value)}
                      placeholder={"ООО «...», ИНН ..., КПП ...\nР/с ..., Банк ..., БИК ..., К/с ...\nНазначение платежа: оплата по заявке TP-…"}
                    />
                  </Field>
                  <p className="carrier-offer-hint" style={{ gridColumn: "1 / -1", margin: 0, fontSize: 12, color: "#9fb9a6" }}>
                    Счёт, договор или акт в PDF / Word / Excel приложите кнопкой «Файл» ниже — заказчик сможет их скачать.
                  </p>
                </div>
              </div>
            )}
            <PickedFiles files={files} disabled={busy} onRemove={(i) => setFiles((list) => list.filter((_, index) => index !== i))} />
            <div className="carrier-chat-input-row">
              <FilePicker files={files} onChange={setFiles} disabled={busy || activeOrder.status === "cancelled"}
                onError={(message) => onNotify(message, true)} />
              <button
                type="button"
                className={`carrier-offer-toggle ${showOffer ? "active" : ""}`}
                onClick={openOfferComposer}
              >
                <CreditCard size={15} />
                {showOffer ? "Скрыть счёт" : "Выставить счёт"}
              </button>
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Напишите ответ заказчику по подаче, автобусу и условиям…"
              />
              <Button type="submit" busy={busy}>
                <Send size={15} />
                Отправить
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FleetVehicleCardBadge({ kind }: { kind: string }) {
  return (
    <span className="carrier-vehicle-kind">
      <BusFront size={13} />
      {kind === "minibus" ? "Микроавтобус" : kind === "van" ? "Минивэн" : "Автобус"}
    </span>
  );
}

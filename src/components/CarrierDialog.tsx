"use client";
import { OpgdInspectorBox } from "./ChildrenOpgdPanel";
import RealReviews from "./RealReviews";
import ConsentChecks from "./ConsentChecks";
import { trackCarrier } from "@/lib/carrier-tracking";
import { trustLabel } from "@/lib/plans";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Baby,
  BadgeCheck,
  Building2,
  BusFront,
  CalendarDays,
  Check,
  ChevronDown,
  FileCheck2,
  Globe,
  Heart,
  Mail,
  MessageCircle,
  MessageSquareText,
  Phone,
  PlugZap,
  ShieldCheck,
  Siren,
  Snowflake,
  Star,
  UsersRound,
  Wifi,
  Crown,
} from "lucide-react";
import { CHILDREN_EQUIPMENT } from "@/lib/children-opgd";
import {
  AMENITIES,
  BUS_CLASSES,
  KINDS,
  dateText,
  money,
  plural,
  ratingText,
  type Carrier,
  type Trip,
  type Account,
} from "@/lib/types";
import { errorText } from "@/lib/client";
import { Button, Field, Honeypot, Modal, Notice, Verified } from "./ui";

export default function CarrierDialog({
  c,
  trip,
  account,
  saved,
  onSave,
  onClose,
  onBooked,
  initialTab = "about",
  onReviewsChanged,
  signedInRole = null,
}: {
  c: Carrier;
  trip: Trip;
  account: Account | null;
  saved: boolean;
  onSave: () => void;
  onClose: () => void;
  onBooked: (id: number) => Promise<void>;
  initialTab?: "about" | "reviews";
  signedInRole?: "customer" | "carrier" | null;
  onReviewsChanged?: (carrierId: number, summary: { rating: number; count: number }) => void;
}) {
  const [stage, setStage] = useState<"detail" | "book">("detail");
  const [tab, setTab] = useState<string>(initialTab);
  const [ratingNow, setRatingNow] = useState({ rating: c.rating, count: c.reviews });
  const photos = c.gallery && c.gallery.length > 0 ? c.gallery : [c.image];
  const [activePhoto, setActivePhoto] = useState(photos[0] || c.image);
  const [draft, setDraft] = useState<Trip>({
    ...trip,
    passengers: Math.min(trip.passengers, c.seats),
  });
  const [pickupTime, setPickupTime] = useState("09:00");
  const [isChildrenTrip, setIsChildrenTrip] = useState(
    Boolean(trip.withChildren && c.childrenAllowed),
  );
  const [childrenUnder7, setChildrenUnder7] = useState(false);
  const [chaperonesCount, setChaperonesCount] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dateBusy = Boolean(draft.date && c.unavailableDates?.includes(draft.date));
  useEffect(() => { trackCarrier("view", c.id); }, [c.id]);
  useEffect(() => { if (stage === "book") trackCarrier("booking_start", c.id); }, [stage, c.id]);

  const cleanPhoneDigits = c.phone.replace(/\D/g, "");
  const prefilledText = encodeURIComponent(
    `Здравствуйте! Обращаюсь с площадки TransPort (TP): интересует заказная перевозка${trip.withChildren ? " ДЕТСКОЙ ГРУППЫ (ОПГД)" : ""} ${trip.origin} → ${trip.destination}, дата ${dateText(trip.date, true)}, ${Math.min(trip.passengers, c.seats)} чел. (${c.model}). Подскажите стоимость и условия?`,
  );
  const whatsappHref =
    !c.demo && cleanPhoneDigits.length >= 10
      ? `https://wa.me/${cleanPhoneDigits.replace(/^8/, "7")}?text=${prefilledText}`
      : null;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget).entries());
    setError("");
    setBusy(true);
    try {
      const payload = {
        ...data,
        ...draft,
        time: pickupTime,
        isChildrenTrip,
        childrenUnder7: isChildrenTrip && childrenUnder7,
        chaperonesCount: isChildrenTrip ? chaperonesCount : 0,
        carrierId: c.id,
      };
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Не удалось отправить заявку.");
      await onBooked(result.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={stage === "book" ? "Быстрая заявка и чат" : c.name}
      subtitle={
        stage === "book"
          ? "Укажите имя и телефон — сразу откроется чат с перевозчиком для обмена документами, списками ГАИ и прямой оплаты."
          : undefined
      }
      onClose={() => !busy && onClose()}
      wide
      className="carrier-dialog"
    >
      {stage === "detail" ? (
        <>
          <div className="detail-photo">
            <img src={activePhoto} alt={c.model} />
            <span className="vehicle-tag">{KINDS[c.kind]}</span>
            {c.childrenAllowed && (
              <span className="children-photo-badge">
                <Baby size={13} />
                {c.gaiNotificationSupport
                  ? "Дети · ГАИ под ключ"
                  : "Дети · ОПГД"}
              </span>
            )}
            <button
              className={`heart-button ${saved ? "is-saved" : ""}`}
              aria-label="Сохранить в избранное"
              aria-pressed={saved}
              onClick={onSave}
            >
              <Heart size={18} fill={saved ? "currentColor" : "none"} />
            </button>
          </div>
          {photos.length > 1 && (
            <div className="detail-gallery-strip">
              {photos.map((src, idx) => (
                <button
                  type="button"
                  key={src + idx}
                  className={activePhoto === src ? "active" : ""}
                  onClick={() => setActivePhoto(src)}
                  aria-label={`Фото транспорта ${idx + 1}`}
                >
                  <img src={src} alt="" />
                </button>
              ))}
            </div>
          )}
          <div className="detail-overview">
            <div>
              <span className="muted-caption">Флагманский транспорт</span>
              <h3>{c.model}</h3>
            </div>
            <span className="detail-rating">
              <Star size={15} fill="currentColor" />
              {ratingNow.count ? ratingText(ratingNow.rating) : "Новый"}
              <small>({ratingNow.count})</small>
            </span>
          </div>
          <div className="detail-facts">
            {c.kind === "bus" && c.busClass && <span><BusFront size={15} />Автобус · {BUS_CLASSES[c.busClass]}</span>}
            {c.corporateShuttle && <span><UsersRound size={15} />Корпоративная развозка</span>}
            <span>
              <UsersRound size={15} />
              {c.seats} {plural(c.seats, ["место", "места", "мест"])}
            </span>
            <span>
              <BusFront size={15} />
              Парк: {c.fleetSize || 1}{" "}
              {plural(c.fleetSize || 1, ["единица", "единицы", "единиц"])}
            </span>
            <span>
              <CalendarDays size={15} />
              {c.year} г. · стаж {c.experienceYears || 5}{" "}
              {plural(c.experienceYears || 5, ["год", "года", "лет"])}
            </span>
            {c.verified && (
              <span>
                <BadgeCheck size={16} />
                Проверен TP
              </span>
            )}
          </div>

          <div className="direct-connect-bar">
            <a
              className="direct-connect-chip"
              href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}
              onClick={() => trackCarrier("phone", c.id)}
            >
              <Phone size={15} />
              <span>{c.phone}</span>
            </a>
            {whatsappHref && (
              <a
                className="direct-connect-chip whatsapp-chip"
                href={whatsappHref}
                onClick={() => trackCarrier("whatsapp", c.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={15} />
                <span>WhatsApp в 1 клик</span>
                <ArrowUpRight size={13} />
              </a>
            )}
            {c.website && (
              <a
                onClick={() => trackCarrier("website", c.id)}
                className="direct-connect-chip"
                href={
                  c.website.startsWith("http")
                    ? c.website
                    : `https://t.me/${c.website.replace(/^(@|t\.me\/)/, "")}`
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                <Globe size={15} />
                <span>{c.website}</span>
                <ArrowUpRight size={13} />
              </a>
            )}
            {!c.demo && (
              <a className="direct-connect-chip" href={`mailto:${c.email}`}>
                <Mail size={15} />
                <span>{c.email}</span>
              </a>
            )}
          </div>

          {c.trust && (
            <section className={`trust-passport trust-${c.trust.level}`} aria-label="Паспорт перевозчика">
              <div className="trust-passport-score">
                <strong>{c.trust.score}</strong>
                <span>из 100</span>
              </div>
              <div className="trust-passport-body">
                <div className="trust-passport-title">
                  <ShieldCheck size={15} /> Паспорт перевозчика · надёжность {trustLabel(c.trust.score).toLowerCase()}
                  {c.plan === "premium" && <span className="plan-badge plan-premium inline"><Crown size={11} /> Премиум-партнёр</span>}
                  {c.plan === "business" && <span className="plan-badge plan-business inline"><Crown size={11} /> Бизнес</span>}
                </div>
                <ul>
                  <li className={c.trust.verifiedDocs ? "ok" : ""}>{c.trust.verifiedDocs ? "Документы проверены TransPort" : "Документы на проверке"}</li>
                  {c.trust.memberSince && <li>На TransPort с {["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"][new Date(c.trust.memberSince).getMonth()]} {new Date(c.trust.memberSince).getFullYear()} г.</li>}
                  <li className={c.trust.completedTrips ? "ok" : ""}>Подтверждённых поездок: {c.trust.completedTrips}</li>
                  {c.trust.recentTrips!==undefined && <li>За 90 дней подтверждено поездок · {c.trust.recentTrips}</li>}
                  {c.trust.repeatClients!==undefined && <li>Заказчиков с повторными поездками · {c.trust.repeatClients}</li>}
                  {c.trust.responseMinutes !== null && <li>Отвечает обычно за {c.trust.responseMinutes < 60 ? `${c.trust.responseMinutes} мин` : `${Math.round(c.trust.responseMinutes / 60)} ч`}</li>}
                  {c.trust.declineRate !== null && <li className={c.trust.declineRate <= 10 ? "ok" : "warn"}>Отказов от заявок: {c.trust.declineRate}%</li>}
                  <li className={c.trust.openClaims ? "warn" : "ok"}>{c.trust.openClaims ? `Открытых жалоб: ${c.trust.openClaims}` : "Нет открытых жалоб"}</li>
                </ul>
              </div>
            </section>
          )}

          <div className="tabs">
            <button
              className={tab === "about" ? "active" : ""}
              onClick={() => setTab("about")}
            >
              О компании и оплате
            </button>
            <button
              className={tab === "reviews" ? "active" : ""}
              onClick={() => setTab("reviews")}
            >
              Отзывы <small>{ratingNow.count}</small>
            </button>
          </div>
          {tab === "about" ? (
            <div className="detail-section">
              <p>
                {c.about ||
                  `${c.name} выполняет заказные перевозки пассажиров и организаций. Договор, счета и расчёт напрямую с компанией в чате сделки.`}
              </p>

              {c.childrenAllowed && (
                <div className="carrier-opgd-detail-card">
                  <div className="carrier-opgd-detail-head">
                    <Siren size={16} />
                    <strong>
                      Допущен к перевозке групп детей (Постановление № 1527)
                    </strong>
                    {c.gaiNotificationSupport && (
                      <span className="gai-turnkey-tag">
                        Подача в Госавтоинспекцию под ключ
                      </span>
                    )}
                  </div>
                  <div className="carrier-opgd-eq-tags">
                    {(c.childrenEquipment && c.childrenEquipment.length
                      ? c.childrenEquipment
                      : Object.keys(CHILDREN_EQUIPMENT)
                    ).map((k) => (
                      <span key={k}>
                        <Check size={12} /> {CHILDREN_EQUIPMENT[k] || k}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="carrier-dossier">
                {c.inn && (
                  <div>
                    <Building2 size={14} />
                    <span>
                      ИНН: <b>{c.inn}</b>
                      {c.ogrn ? ` · ОГРН ${c.ogrn}` : ""}
                    </span>
                  </div>
                )}
                {c.licenseNumber && (
                  <div>
                    <FileCheck2 size={14} />
                    <span>
                      Лицензия: <b>{c.licenseNumber}</b>
                    </span>
                  </div>
                )}
                <div>
                  <ShieldCheck size={14} />
                  <span>
                    Прямая оплата перевозчику:{" "}
                    <b>
                      {c.paymentTerms ||
                        "По счёту ООО/ИП, СБП или платёжной ссылке банка перевозчика (0% комиссии TP)"}
                    </b>
                  </span>
                </div>
              </div>

              <h4>Оснащение салона и безопасность</h4>
              <div className="amenity-chips">
                {c.amenities.map((a) => (
                  <span key={a}>
                    {a === "wifi" ? (
                      <Wifi size={14} />
                    ) : a === "climate" ? (
                      <Snowflake size={14} />
                    ) : a === "usb" ? (
                      <PlugZap size={14} />
                    ) : (
                      <Check size={14} />
                    )}{" "}
                    {AMENITIES[a] || a}
                  </span>
                ))}
              </div>

              <h4>Города и направления</h4>
              <p className="carrier-cities-line">{c.cities.join(" · ")}</p>
            </div>
          ) : (
            <div className="detail-section">
              <RealReviews
                carrierId={c.id}
                onChanged={(summary) => {
                  setRatingNow(summary);
                  onReviewsChanged?.(c.id, summary);
                }}
              />
            </div>
          )}
          <div className="dialog-action-bar">
            <div>
              <small>Прямой тариф перевозчика</small>
              <strong>от {money(c.price)}</strong>
            </div>
            <Button onClick={() => setStage("book")}>
              <MessageSquareText size={16} />
              Написать в чат / Заявка
              <ArrowRight size={15} />
            </Button>
          </div>
          {c.demo && (
            <p className="demo-footnote">
              Демонстрационный профиль. Вы можете протестировать заявку, живой
              чат сделки и обмен документами в 1 клик.
            </p>
          )}
        </>
      ) : signedInRole !== "customer" ? (
        <div className="booking-login-gate">
          <MessageSquareText size={26} />
          <h3>{signedInRole === "carrier" ? "Заявки отправляют заказчики" : "Войдите, чтобы отправить заявку"}</h3>
          <p>
            {signedInRole === "carrier"
              ? "Вы вошли как перевозчик. Чтобы заказать транспорт, войдите в аккаунт заказчика."
              : "Ответ перевозчика, счёт с реквизитами и документы придут в раздел «Мои заявки и чаты» и на вашу почту. Регистрация бесплатна и занимает минуту."}
          </p>
          <div className="booking-login-actions">
            <a className="deal-pay-link" href={`/account?role=customer&mode=login&next=${encodeURIComponent(`/?carrier=${c.id}`)}`}>Войти</a>
            <a className="customer-paid-btn" href={`/account?role=customer&next=${encodeURIComponent(`/?carrier=${c.id}`)}`}>Зарегистрироваться</a>
            <button type="button" className="text-link" onClick={() => setStage("detail")}>Назад к перевозчику</button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="booking-form">
          <Honeypot />
          <button
            className="text-link back-link"
            type="button"
            onClick={() => setStage("detail")}
          >
            <ArrowLeft size={14} />К карточке компании
          </button>
          <div className="booking-carrier">
            <img src={c.image} alt={c.model} />
            <div>
              <strong>
                {c.name} {c.verified && <Verified />}
              </strong>
              <small>
                {c.model} · {c.seats} мест · парк {c.fleetSize || 1} ед.
              </small>
            </div>
            <b>от {money(c.price)}</b>
          </div>

          <div className="booking-route">
            <small>ПАРАМЕТРЫ ВАШЕЙ ПОЕЗДКИ</small>
            <strong>
              {draft.origin}
              <ArrowRight size={16} />
              {draft.destination}
            </strong>
            <div>
              <span>
                <CalendarDays size={14} />
                {dateText(draft.date, true)}
              </span>
              <span>
                <UsersRound size={14} />
                {draft.passengers} чел.
              </span>
            </div>
          </div>

          {c.childrenAllowed ? (
            <div className="booking-children-switch-wrap">
              <label className="check-row opgd-booking-toggle">
                <input
                  type="checkbox"
                  checked={isChildrenTrip}
                  onChange={(e) => setIsChildrenTrip(e.target.checked)}
                />
                <span>
                  <b>
                    Организованная перевозка группы детей (школьный класс /
                    секция · ОПГД)
                  </b>
                </span>
              </label>

              {isChildrenTrip && (
                <OpgdInspectorBox
                  origin={draft.origin}
                  destination={draft.destination}
                  date={draft.date}
                  time={pickupTime}
                  passengers={draft.passengers}
                  busSeats={c.seats}
                  childrenUnder7={childrenUnder7}
                  onToggleUnder7={setChildrenUnder7}
                  chaperonesCount={chaperonesCount}
                  onChangeChaperones={setChaperonesCount}
                />
              )}
            </div>
          ) : (
            trip.withChildren && (
              <Notice error>
                У этого перевозчика не отмечен допуск к организованной перевозке
                групп детей (ОПГД). Выберите компанию с бейджем «Дети · ГАИ».
              </Notice>
            )
          )}

          <div className="form-grid">
            <Field label="Ваше имя *">
              <input
                name="contactName"
                required
                autoFocus
                autoComplete="name"
                defaultValue={account?.role !== "guest" ? account?.name : ""}
                placeholder="Как к вам обращаться?"
                maxLength={100}
              />
            </Field>
            <Field label="Телефон для связи *">
              <input
                name="phone"
                type="tel"
                required
                autoComplete="tel"
                placeholder="+7 (999) 000-00-00"
              />
            </Field>
            <Field
              label="Первое сообщение в чат (необязательно)"
              hint="Договоры, списки детей для ГАИ и реквизиты ООО можно прикрепить прямо в чате."
              full
            >
              <textarea
                name="notes"
                placeholder={
                  isChildrenTrip
                    ? "Например: школьная экскурсия, нужна подача уведомления в ГАИ от перевозчика"
                    : "Например: нужен трансфер туда-обратно, оплата по безналу от ООО"
                }
                maxLength={2000}
                rows={2}
              />
            </Field>
          </div>

          <details className="secure-form-note" open={isChildrenTrip || dateBusy}>
            <summary>
              <CalendarDays size={15} />
              Время выезда, адрес подачи, организация / школа и email
              <ChevronDown size={13} />
            </summary>
            <div className="form-grid optional-booking-grid">
              <Field label="Адрес подачи автобуса">
                <input
                  name="pickup"
                  placeholder="Школа, адрес или вокзал/аэропорт"
                  maxLength={300}
                />
              </Field>
              <Field label="Время подачи">
                <input
                  name="time"
                  type="time"
                  value={pickupTime}
                  onChange={(e) => setPickupTime(e.target.value)}
                />
              </Field>
              <Field label="Школа / Организация и ИНН">
                <input
                  name="organization"
                  placeholder="ГБОУ СОШ №... / ООО «Компания», ИНН"
                  maxLength={200}
                />
              </Field>
              <Field label="Email для дублирования уведомлений">
                <input
                  name="email"
                  type="email"
                  defaultValue={account?.email || ""}
                  placeholder="name@school.ru"
                />
              </Field>
              <Field label={isChildrenTrip ? "Количество детей" : "Пассажиров"}>
                <input
                  type="number"
                  min="1"
                  max={c.seats}
                  value={draft.passengers}
                  onChange={(e) =>
                    setDraft({ ...draft, passengers: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Дата выезда">
                <input
                  type="date"
                  value={draft.date}
                  aria-invalid={dateBusy}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                />
              </Field>
            </div>
          </details>

          {dateBusy && (
            <Notice error>
              Перевозчик отметил {dateText(draft.date, true)} как занятую дату. Выберите другую дату выезда в параметрах поездки или другого перевозчика.
            </Notice>
          )}
          <ConsentChecks publication="Согласен(на) на передачу моих контактов и данных заявки выбранному перевозчику" />
          {error && <Notice error>{error}</Notice>}
          <div className="form-actions">
            <small>
              <ShieldCheck size={15} />
              Оплата поездки — напрямую перевозчику после согласования в чате
            </small>
            <Button type="submit" busy={busy} disabled={dateBusy}>
              <MessageSquareText size={16} />
              Открыть чат с перевозчиком
              <ArrowRight size={16} />
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

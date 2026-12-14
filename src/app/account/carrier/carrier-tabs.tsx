"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Baby,
  BusFront,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Megaphone,
  MessageSquareText,
  Paperclip,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  Send,
  Sparkles,
  Upload,
  UsersRound,
  X,
} from "lucide-react";
import { CarrierInvoiceModal } from "./carrier-invoice-modal";

function fileBadgeClass(name?: string | null) {
  if (!name) return "badge-other";
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "pdf") return "badge-pdf";
  if (ext === "doc" || ext === "docx") return "badge-doc";
  if (ext === "xls" || ext === "xlsx") return "badge-xls";
  if (["png", "jpg", "jpeg", "webp"].includes(ext || "")) return "badge-img";
  return "badge-other";
}

function fileBadgeLabel(name?: string | null) {
  if (!name) return "ФАЙЛ";
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "pdf") return "PDF";
  if (ext === "doc" || ext === "docx") return "WORD";
  if (ext === "xls" || ext === "xlsx") return "EXCEL";
  if (["png", "jpg", "jpeg", "webp"].includes(ext || "")) return "СКАН";
  return ext?.toUpperCase() || "ФАЙЛ";
}

function formatFileSize(bytes?: number | null) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}
import type { PublicUser } from "@/lib/auth";
import { STATUS, dateText, money, normalizeCityKey } from "@/lib/types";
import { Button, Field, Modal, Notice } from "@/components/ui";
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
            return (
              <button
                type="button"
                key={key}
                disabled={key < today}
                className={blocked ? "selected" : ""}
                onClick={() => toggleDate(key)}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        <p className="carrier-muted" style={{ marginTop: 12 }}>
          Выбрано занятых дат: <strong>{dates.length}</strong>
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
                ? data.accessType === "promo"
                  ? "Бесплатный период активирован"
                  : "Подписка оплачена"
                : `Тариф партнёра — ${data.price}`}
            </h2>
          </div>
        </div>

        {data.paid ? (
          <div className="carrier-sub-active-box">
            <p>
              {data.periodEndsAt
                ? `Действует до ${new Date(data.periodEndsAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}.`
                : `${data.accessType === "promo" ? `${data.accessMonths || 3} бесплатных месяца` : "Оплаченный месяц"} начнут отсчёт автоматически сразу после одобрения и публикации вашей компании в каталоге.`}
            </p>
            <span className="carrier-paid">
              <CircleCheck size={16} />
              {data.accessType === "promo" ? "Акционное размещение · 0 ₽" : "Оплата подтверждена"}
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
              {data.configured ? (
                <Button
                  type="button"
                  busy={busy}
                  onClick={() => void onCall("/api/carrier/payment")}
                >
                  Оплатить {money(data.priceRub)} через ЮKassa
                  <ArrowRight size={15} />
                </Button>
              ) : (
                <div className="carrier-alert">
                  <CircleAlert size={16} /> Онлайн-оплата ЮKassa подключается владельцем площадки.
                  {data.promo.available
                    ? " Воспользуйтесь бесплатным периодом выше."
                    : ""}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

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
                    {p.source === "promo"
                      ? `Бесплатный период (${p.periodMonths} мес.)`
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
  data,
  onCountChange,
  onNotify,
}: {
  data: OnboardingData;
  onCountChange: (count: number) => void;
  onNotify: (message: string, isError?: boolean) => void;
}) {
  const [tenders, setTenders] = useState<TenderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyMyCities, setOnlyMyCities] = useState(false);
  const [openOfferId, setOpenOfferId] = useState<number | null>(null);
  const [price, setPrice] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/carrier/tenders", { cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить биржу заказов.");
    const payload = await response.json() as { tenders: TenderItem[] };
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

  const visibleTenders = onlyMyCities && myCitiesSet.size > 0
    ? tenders.filter((t) => {
        const o = normalizeCityKey(t.origin);
        const d = normalizeCityKey(t.destination);
        return myCitiesSet.has(o) || myCitiesSet.has(d);
      })
    : tenders;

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
            <article className="carrier-tender-card" key={t.id}>
              <div className="carrier-tender-head">
                <div>
                  <span className="carrier-tender-num">Заявка № ТЗ-{String(t.id).padStart(4, "0")}</span>
                  <h4>
                    {t.origin} → {t.destination}
                  </h4>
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
          <h3>Пока нет открытых тендеров</h3>
          <p>
            Когда заказчики будут отправлять общие заявки на подбор автобуса, они сразу появятся здесь.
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
}: {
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
  const [offerVat, setOfferVat] = useState("Без НДС");
  const [offerUrl, setOfferUrl] = useState("");
  const [offerReq, setOfferReq] = useState("");
  const [offerPurpose, setOfferPurpose] = useState("");
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    url: string;
    mime: string;
    size: number;
  } | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  const buildAutoPurpose = useCallback((order: CarrierOrderItem, vatText: string) => {
    return `Оплата заказной перевозки по маршруту ${order.origin} — ${order.destination} (${order.passengers} пасс., дата ${order.tripDate}) по счёту № TP-${String(order.id).padStart(4, "0")}. ${vatText}.`;
  }, []);

  const openOfferComposer = () => {
    if (!activeOrder) return;
    setOfferAmount(String(activeOrder.amount || data.vehicles[0]?.pricePerDay || 35000));
    setOfferUrl(data.profile?.directPaymentUrl || "");
    const profileReq = data.profile?.paymentRequisites || (data.profile ? [
      data.profile.companyName,
      `ИНН: ${data.profile.inn}`,
      data.profile.ogrn ? `ОГРН: ${data.profile.ogrn}` : "",
      data.profile.paymentTerms || "",
    ].filter(Boolean).join(", ") : "");
    setOfferReq(profileReq);
    setOfferVat("Без НДС");
    setOfferPurpose(buildAutoPurpose(activeOrder, "Без НДС"));
    setShowOffer((v) => !v);
  };

  const fillFromProfile = () => {
    if (!activeOrder) return;
    const profileReq = data.profile?.paymentRequisites || (data.profile ? [
      data.profile.companyName,
      `ИНН: ${data.profile.inn}`,
      data.profile.ogrn ? `ОГРН: ${data.profile.ogrn}` : "",
      data.profile.paymentTerms || "",
    ].filter(Boolean).join(", ") : "");
    setOfferReq(profileReq);
    if (data.profile?.directPaymentUrl) setOfferUrl(data.profile.directPaymentUrl);
    setOfferPurpose(buildAutoPurpose(activeOrder, offerVat));
    onNotify("Реквизиты и назначение платежа заполнены из профиля компании.");
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
      onNotify("Скопировано в буфер обмена");
    } catch {
      // ignore
    }
  };

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onNotify("Файл слишком большой. Максимальный размер — 10 МБ.", true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachedFile({
        name: file.name,
        url: String(reader.result),
        mime: file.type || "application/octet-stream",
        size: file.size,
      });
      onNotify(`Файл «${file.name}» прикреплён к счёту.`);
    };
    reader.readAsDataURL(file);
  };

  async function sendReply(event: FormEvent) {
    event.preventDefault();
    if (!activeOrder) return;
    setBusy(true);
    try {
      const response = await fetch("/api/carrier/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: activeOrder.id,
          action: "message",
          body: replyText.trim(),
          offerAmount: showOffer && offerAmount ? Number(offerAmount) : null,
          offerPaymentUrl: showOffer ? offerUrl.trim() : null,
          offerRequisites: showOffer ? offerReq.trim() : null,
          offerPurpose: showOffer ? offerPurpose.trim() : null,
          offerVat: showOffer ? offerVat : null,
          attachmentName: attachedFile?.name ?? null,
          attachmentUrl: attachedFile?.url ?? null,
          attachmentMime: attachedFile?.mime ?? null,
          attachmentSize: attachedFile?.size ?? null,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось отправить сообщение.");
      setReplyText("");
      setAttachedFile(null);
      setShowOffer(false);
      await load();
      onNotify(showOffer ? "Счёт, реквизиты и документы отправлены в чат сделки!" : "Сообщение отправлено.");
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : "Ошибка отправки.", true);
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(status: "approved" | "paid" | "completed" | "declined") {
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
      onNotify(
        status === "completed"
          ? "Поездка успешно завершена. Заказчик приглашён оставить отзыв!"
          : "Статус заявки обновлён.",
      );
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

          <div className="carrier-chat-status-actions">
            <button
              type="button"
              disabled={busy || activeOrder.status === "approved" || activeOrder.status === "completed"}
              onClick={() => void changeStatus("approved")}
            >
              <Check size={14} /> Подтвердить заявку
            </button>
            <button
              type="button"
              disabled={busy || activeOrder.status === "paid" || activeOrder.status === "completed"}
              onClick={() => void changeStatus("paid")}
            >
              <CircleCheck size={14} /> Отметить оплаченной
            </button>
            <button
              type="button"
              className="carrier-status-btn-complete"
              disabled={busy || activeOrder.status === "completed"}
              onClick={() => void changeStatus("completed")}
              title="Завершить поездку и отправить заказчику запрос отзыва"
            >
              <CheckCircle2 size={14} /> Завершить поездку
            </button>
            <button
              type="button"
              className="danger"
              disabled={busy || activeOrder.status === "declined" || activeOrder.status === "completed"}
              onClick={() => void changeStatus("declined")}
            >
              Отклонить
            </button>
          </div>

          {activeOrder.status === "completed" ? (
            <div className="carrier-trip-completed-badge">
              <CheckCircle2 size={16} />
              <span>
                <b>Поездка успешно завершена.</b> Сделка закрыта. Заказчику отправлено уведомление для подтверждения и оценки качества обслуживания.
              </span>
            </div>
          ) : (activeOrder.status === "paid" || activeOrder.status === "approved") ? (
            <div className="carrier-trip-complete-prompt">
              <div className="carrier-trip-prompt-text">
                <strong>Пассажиры доставлены?</strong>
                <span>Если рейс состоялся, завершите поездку — заказчик получит подтверждение и форму оценки вашей компании.</span>
              </div>
              <button
                type="button"
                className="btn-complete-trip"
                disabled={busy}
                onClick={() => void changeStatus("completed")}
              >
                <CheckCircle2 size={14} /> Поездка завершилась
              </button>
            </div>
          ) : null}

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
                  <div className="carrier-msg-offer">
                    <div className="carrier-msg-offer-head">
                      <strong>Счёт на оплату: {money(m.offerAmount)}</strong>
                      {m.offerVat && <span className="carrier-offer-vat-badge">{m.offerVat}</span>}
                    </div>

                    {m.offerRequisites && (
                      <div className="carrier-offer-detail-row">
                        <span><b>Реквизиты:</b> {m.offerRequisites}</span>
                        <button
                          type="button"
                          className="carrier-copy-btn"
                          onClick={() => copyText(m.offerRequisites!, `req-${m.id}`)}
                          title="Скопировать реквизиты"
                        >
                          {copiedId === `req-${m.id}` ? <Check size={12} /> : <Copy size={12} />}
                          {copiedId === `req-${m.id}` ? "Скопировано" : "Копировать"}
                        </button>
                      </div>
                    )}

                    {m.offerPurpose && (
                      <div className="carrier-offer-detail-row">
                        <span><b>Назначение платежа:</b> {m.offerPurpose}</span>
                        <button
                          type="button"
                          className="carrier-copy-btn"
                          onClick={() => copyText(m.offerPurpose!, `purp-${m.id}`)}
                          title="Скопировать назначение платежа"
                        >
                          {copiedId === `purp-${m.id}` ? <Check size={12} /> : <Copy size={12} />}
                          {copiedId === `purp-${m.id}` ? "Скопировано" : "Копировать"}
                        </button>
                      </div>
                    )}

                    {m.offerPaymentUrl && (
                      <div className="carrier-offer-payment-link">
                        <a href={m.offerPaymentUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink size={13} /> Оплатить по ссылке банка / СБП
                        </a>
                      </div>
                    )}

                    <div className="carrier-offer-actions-bar">
                      <button
                        type="button"
                        className="carrier-invoice-btn"
                        onClick={() => setInvoiceModalOpen(true)}
                      >
                        <Printer size={13} /> Печатная форма счёта
                      </button>
                    </div>
                  </div>
                )}

                {m.attachmentUrl && (
                  <div className="carrier-msg-attachment-card">
                    <div className="carrier-attachment-info">
                      <span className={`carrier-file-badge ${fileBadgeClass(m.attachmentName)}`}>
                        {fileBadgeLabel(m.attachmentName)}
                      </span>
                      <div className="carrier-file-texts">
                        <strong>{m.attachmentName || "Документ к заказу"}</strong>
                        {m.attachmentSize && <small>{formatFileSize(m.attachmentSize)}</small>}
                      </div>
                    </div>
                    <a
                      href={m.attachmentUrl}
                      download={m.attachmentName || "document"}
                      className="carrier-attachment-download-btn"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download size={14} /> Скачать
                    </a>
                  </div>
                )}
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
                  <Field label="НДС / Налогообложение">
                    <select
                      value={offerVat}
                      onChange={(e) => {
                        const vat = e.target.value;
                        setOfferVat(vat);
                        if (activeOrder) setOfferPurpose(buildAutoPurpose(activeOrder, vat));
                      }}
                    >
                      <option value="Без НДС">Без НДС (УСН / Патент / самозанятый)</option>
                      <option value="В т.ч. НДС 20%">В т.ч. НДС 20%</option>
                      <option value="НДС не облагается">НДС не облагается</option>
                    </select>
                  </Field>
                  <Field label="Прямая ссылка банка / СБП">
                    <input
                      type="url"
                      value={offerUrl}
                      onChange={(e) => setOfferUrl(e.target.value)}
                      placeholder="https://..."
                    />
                  </Field>
                  <Field
                    label="Реквизиты для оплаты"
                    hint="Р/с, Банк, БИК, ИНН компании"
                    full
                  >
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <input
                        value={offerReq}
                        onChange={(e) => setOfferReq(e.target.value)}
                        placeholder="ООО «...», ИНН ..., БИК ..., Р/с ..., Банк ..."
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        className="carrier-fast-fill-btn"
                        onClick={fillFromProfile}
                        title="Подставить реквизиты из анкеты перевозчика"
                      >
                        <Sparkles size={12} /> Из анкеты
                      </button>
                    </div>
                  </Field>
                  <Field
                    label="Назначение платежа для платёжного поручения"
                    hint="Заказчик или бухгалтер сможет скопировать в банковское приложение в 1 клик"
                    full
                  >
                    <input
                      value={offerPurpose}
                      onChange={(e) => setOfferPurpose(e.target.value)}
                      placeholder="Оплата заказной перевозки по счёту..."
                    />
                  </Field>
                  <Field
                    label="Прикрепить счёт / договор (PDF, Word, Excel, скан)"
                    hint="Поддерживаются файлы .pdf, .doc, .docx, .xls, .xlsx, .png, .jpg до 10 МБ"
                    full
                  >
                    <div className="carrier-attach-bar">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                        onChange={handleFileAttach}
                        style={{ display: "none" }}
                      />
                      <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="carrier-attach-btn"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Paperclip size={14} /> Выбрать файл с диска
                        </button>
                        <button
                          type="button"
                          className="carrier-attach-btn"
                          onClick={() => setInvoiceModalOpen(true)}
                        >
                          <Printer size={14} /> Сформировать счёт-бланк
                        </button>
                      </div>
                      {attachedFile && (
                        <div className="carrier-file-chip">
                          <FileText size={14} />
                          <span><b>{attachedFile.name}</b> ({formatFileSize(attachedFile.size)})</span>
                          <button
                            type="button"
                            onClick={() => setAttachedFile(null)}
                            title="Убрать прикреплённый файл"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </Field>
                </div>
              </div>
            )}
            <div className="carrier-chat-input-row">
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

          {invoiceModalOpen && (
            <CarrierInvoiceModal
              order={activeOrder}
              carrierData={data}
              offerAmount={Number(offerAmount) || activeOrder.amount || 35000}
              offerVat={offerVat}
              offerPurpose={offerPurpose || buildAutoPurpose(activeOrder, offerVat)}
              offerRequisites={offerReq}
              onClose={() => setInvoiceModalOpen(false)}
            />
          )}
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

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Clock3,
  CreditCard,
  Download,
  FileText,
  HelpCircle,
  Megaphone,
  MessageSquareText,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
  UsersRound,
  XCircle,
} from "lucide-react";
import { money } from "@/lib/types";

type ChatMsg = {
  id: number;
  senderRole: "customer" | "carrier" | "system";
  senderName: string;
  body: string;
  offerAmount: number | null;
  offerVat: string | null;
  offerPaymentUrl: string | null;
  offerRequisites: string | null;
  offerPurpose: string | null;
  attachmentName: string | null;
  attachmentUrl: string | null;
  attachmentSize: number | null;
  createdAt: string;
};

type OrderReview = {
  cleanliness: number;
  driving: number;
  politeness: number;
  punctuality: number;
  overall: number;
  comment: string;
  createdAt: string;
};

type OwnerOrderItem = {
  id: number;
  carrierId: number;
  carrierName: string;
  carrierInn: string | null;
  carrierPhone: string | null;
  origin: string;
  destination: string;
  tripDate: string;
  tripTime: string;
  passengers: number;
  contactName: string;
  phone: string;
  email: string;
  organization: string;
  notes: string;
  isChildrenTrip: boolean;
  status: "pending" | "approved" | "paid" | "completed" | "cancelled" | "declined";
  declineReason: string | null;
  cancelReason: string | null;
  failureReason: string | null;
  completedAt: string | null;
  amount: number;
  createdAt: string;
  updatedAt: string;
  messagesCount: number;
  hasInvoice: boolean;
  hasAttachment: boolean;
  review: OrderReview | null;
  messages: ChatMsg[];
};

type OwnerTenderItem = {
  id: number;
  origin: string;
  destination: string;
  tripDate: string;
  tripTime: string;
  passengers: number;
  isChildrenTrip: boolean;
  targetBudget: number | null;
  contactName: string;
  phone: string;
  organization: string;
  notes: string;
  status: string;
  createdAt: string;
  offersCount: number;
};

type OrderStats = {
  totalOrders: number;
  completedCount: number;
  paidCount: number;
  inProgressCount: number;
  cancelledCount: number;
  declinedCount: number;
  failedCount: number;
  completedRevenueRub: number;
  paidRevenueRub: number;
  lostRevenueRub: number;
  inProgressRevenueRub: number;
  successRatePercent: number;
  tendersCount: number;
  openTendersCount: number;
};

export default function OwnerOrdersPanel() {
  const [orders, setOrders] = useState<OwnerOrderItem[]>([]);
  const [tenders, setTenders] = useState<OwnerTenderItem[]>([]);
  const [stats, setStats] = useState<OrderStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Filters
  const [statusFilter, setStatusFilter] = useState<
    "all" | "completed" | "paid" | "active" | "failed" | "cancelled" | "declined"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [childrenOnly, setChildrenOnly] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);
  const [showTenders, setShowTenders] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/owner/orders", { cache: "no-store" });
      if (!response.ok) {
        const errJson = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Ошибка сервера (${response.status})`);
      }
      const json = await response.json();
      setOrders(json.orders || []);
      setTenders(json.tenders || []);
      setStats(json.stats || null);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка загрузки сделок.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (id: number, nextStatus: string, defaultReason?: string) => {
    let note = "";
    if (nextStatus === "declined" || nextStatus === "cancelled") {
      const promptText =
        nextStatus === "declined"
          ? "Укажите причину отклонения поездки перевозчиком:"
          : "Укажите причину отмены поездки заказчиком:";
      const res = window.prompt(promptText, defaultReason || "");
      if (res === null) return;
      note = res.trim();
    } else {
      if (!window.confirm(`Изменить статус сделки № TP-${String(id).padStart(4, "0")}?`)) {
        return;
      }
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/owner/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: nextStatus, note }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось обновить сделку.");
      setNotice("Статус сделки успешно обновлён.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка обновления сделки.");
    } finally {
      setBusy(false);
    }
  };

  const deleteOrder = async (id: number) => {
    if (
      !window.confirm(
        `Удалить запись сделки № TP-${String(id).padStart(4, "0")} и всю переписку? Действие необратимо.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/owner/orders", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось удалить сделку.");
      setNotice("Сделка удалена.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка удаления.");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (!orders.length) return;
    const headers = [
      "№ Сделки",
      "Статус",
      "Маршрут",
      "Дата выезда",
      "Время",
      "Пассажиров",
      "Сумма (руб)",
      "Перевозчик",
      "ИНН перевозчика",
      "Заказчик",
      "Телефон",
      "Организация",
      "Дети (ОПГД)",
      "Причина срыва / отмены",
      "Оценка заказчика",
      "Дата создания",
    ];

    const rows = orders.map((o) => [
      `TP-${String(o.id).padStart(4, "0")}`,
      o.status === "completed"
        ? "Завершена"
        : o.status === "paid"
          ? "Оплачена"
          : o.status === "approved"
            ? "Выставлен счёт"
            : o.status === "pending"
              ? "В работе"
              : o.status === "cancelled"
                ? "Отменена"
                : "Отклонена",
      `"${o.origin} - ${o.destination}"`,
      o.tripDate,
      o.tripTime,
      o.passengers,
      o.amount,
      `"${o.carrierName}"`,
      o.carrierInn || "",
      `"${o.contactName}"`,
      o.phone,
      `"${o.organization || ""}"`,
      o.isChildrenTrip ? "Да" : "Нет",
      `"${o.failureReason || o.declineReason || o.cancelReason || ""}"`,
      o.review ? `${o.review.overall} / 5` : "",
      o.createdAt.slice(0, 10),
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(";"), ...rows.map((e) => e.join(";"))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `transport_deals_${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered list
  const filtered = orders.filter((o) => {
    if (statusFilter === "completed" && o.status !== "completed") return false;
    if (statusFilter === "paid" && o.status !== "paid") return false;
    if (statusFilter === "active" && o.status !== "pending" && o.status !== "approved")
      return false;
    if (
      statusFilter === "failed" &&
      o.status !== "cancelled" &&
      o.status !== "declined"
    )
      return false;
    if (statusFilter === "cancelled" && o.status !== "cancelled") return false;
    if (statusFilter === "declined" && o.status !== "declined") return false;
    if (childrenOnly && !o.isChildrenTrip) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchId = `tp-${String(o.id).padStart(4, "0")}`.includes(q);
      const matchRoute = `${o.origin} ${o.destination}`.toLowerCase().includes(q);
      const matchCarrier = o.carrierName.toLowerCase().includes(q);
      const matchCustomer = o.contactName.toLowerCase().includes(q);
      const matchOrg = o.organization.toLowerCase().includes(q);
      const matchPhone = o.phone.replace(/\D/g, "").includes(q.replace(/\D/g, ""));
      return (
        matchId ||
        matchRoute ||
        matchCarrier ||
        matchCustomer ||
        matchOrg ||
        matchPhone
      );
    }
    return true;
  });

  return (
    <div id="owner-orders" className="owner-card owner-orders-card">
      <div className="owner-orders-head">
        <div>
          <h2>
            Поездки, сделки и контроль статусов <CalendarDays size={20} />
          </h2>
          <p>
            Аудит всех обращений заказчиков: успешно выполненные рейсы, оплаченные
            брони, причины отмен и отказов, прикреплённые счета и оценки качества.
          </p>
        </div>
        <div className="owner-orders-head-actions">
          <button
            type="button"
            className="owner-btn-secondary"
            onClick={exportCsv}
            disabled={!orders.length}
            title="Выгрузить реестр сделок в формате CSV (Excel)"
          >
            <Download size={14} /> Выгрузить в CSV
          </button>
          <button
            type="button"
            className="owner-btn-secondary"
            onClick={load}
            disabled={busy}
            title="Обновить данные"
          >
            <RefreshCw size={14} /> Обновить
          </button>
        </div>
      </div>

      {error && <div className="owner-error" role="alert"><CircleAlert size={16} /> {error}</div>}
      {notice && <p className="owner-save-notice" role="status">{notice}</p>}

      {/* KPI статистика по поездкам */}
      {stats && (
        <div className="owner-orders-kpi-grid">
          <div className="owner-kpi-box kpi-completed">
            <div className="owner-kpi-caption">
              <span>УСПЕШНЫЕ ПОЕЗДКИ</span>
              <CheckCircle2 size={18} />
            </div>
            <strong>
              {stats.completedCount}{" "}
              <small>из {stats.totalOrders}</small>
            </strong>
            <p>
              Выручка выполненных рейсов: <b>{money(stats.completedRevenueRub)}</b>
              <br />
              Конверсия успешности: <b>{stats.successRatePercent}%</b>
            </p>
          </div>

          <div className="owner-kpi-box kpi-paid">
            <div className="owner-kpi-caption">
              <span>ОПЛАЧЕНЫ / ЗАБРОНИРОВАНЫ</span>
              <CreditCard size={18} />
            </div>
            <strong>{stats.paidCount}</strong>
            <p>
              Сумма на бронировании: <b>{money(stats.paidRevenueRub)}</b>
              <br />
              Ожидают дня выезда
            </p>
          </div>

          <div className="owner-kpi-box kpi-active">
            <div className="owner-kpi-caption">
              <span>В СОГЛАСОВАНИИ</span>
              <MessageSquareText size={18} />
            </div>
            <strong>{stats.inProgressCount}</strong>
            <p>
              Потенциальный объём: <b>{money(stats.inProgressRevenueRub)}</b>
              <br />
              Идут чаты и выставление счетов
            </p>
          </div>

          <div className="owner-kpi-box kpi-failed">
            <div className="owner-kpi-caption">
              <span>НЕ СОСТОЯЛОСЬ</span>
              <ShieldAlert size={18} />
            </div>
            <strong>{stats.failedCount}</strong>
            <p>
              Отменены заказчиком: <b>{stats.cancelledCount}</b> · Отклонены: <b>{stats.declinedCount}</b>
              <br />
              Несостоявшийся бюджет: <b>{money(stats.lostRevenueRub)}</b>
            </p>
          </div>
        </div>
      )}

      {/* Сводка причин срыва */}
      {stats && stats.failedCount > 0 && (
        <div className="owner-failures-summary-banner">
          <div className="owner-failures-summary-title">
            <AlertTriangle size={18} />
            <strong>Анализ несостоявшихся поездок ({stats.failedCount})</strong>
          </div>
          <p>
            Из <b>{stats.totalOrders}</b> оформленных заказов не состоялось <b>{stats.failedCount}</b>:
            перевозчики отклонили <b>{stats.declinedCount}</b> заявок (занятость автобусов, несогласование маршрута),
            а заказчики отменили <b>{stats.cancelledCount}</b> (изменение планов, перенос дат).
            Точные причины зафиксированы в карточках ниже.
          </p>
        </div>
      )}

      {/* Панель фильтров и поиска */}
      <div className="owner-orders-toolbar">
        <div className="owner-status-tabs" role="tablist">
          <button
            type="button"
            className={statusFilter === "all" ? "active" : ""}
            onClick={() => setStatusFilter("all")}
          >
            Все ({orders.length})
          </button>
          <button
            type="button"
            className={statusFilter === "completed" ? "active" : ""}
            onClick={() => setStatusFilter("completed")}
          >
            🏁 Завершённые ({stats?.completedCount ?? 0})
          </button>
          <button
            type="button"
            className={statusFilter === "paid" ? "active" : ""}
            onClick={() => setStatusFilter("paid")}
          >
            💳 Оплаченные ({stats?.paidCount ?? 0})
          </button>
          <button
            type="button"
            className={statusFilter === "active" ? "active" : ""}
            onClick={() => setStatusFilter("active")}
          >
            💬 В работе ({stats?.inProgressCount ?? 0})
          </button>
          <button
            type="button"
            className={statusFilter === "failed" ? "active danger" : "danger"}
            onClick={() => setStatusFilter("failed")}
          >
            ⚠️ Несостоявшиеся ({stats?.failedCount ?? 0})
          </button>
          <button
            type="button"
            className={statusFilter === "cancelled" ? "active" : ""}
            onClick={() => setStatusFilter("cancelled")}
          >
            Отмены заказчика ({stats?.cancelledCount ?? 0})
          </button>
          <button
            type="button"
            className={statusFilter === "declined" ? "active" : ""}
            onClick={() => setStatusFilter("declined")}
          >
            Отказы перевозчика ({stats?.declinedCount ?? 0})
          </button>
        </div>

        <div className="owner-orders-search-row">
          <div className="owner-search-field">
            <Search size={15} />
            <input
              type="text"
              placeholder="Поиск: номер TP-0001, город, имя, перевозчик, телефон..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="owner-search-clear"
                onClick={() => setSearchQuery("")}
              >
                ✕
              </button>
            )}
          </div>
          <label className="owner-orders-check-filter">
            <input
              type="checkbox"
              checked={childrenOnly}
              onChange={(e) => setChildrenOnly(e.target.checked)}
            />
            <span>Только детские (ОПГД)</span>
          </label>
        </div>
      </div>

      {loading ? (
        <div className="owner-empty">Загружаем журнал поездок…</div>
      ) : !filtered.length ? (
        <div className="owner-empty">
          По заданным фильтрам сделок не найдено.
          {orders.length > 0 && (
            <button
              type="button"
              className="owner-text-link"
              onClick={() => {
                setStatusFilter("all");
                setSearchQuery("");
                setChildrenOnly(false);
              }}
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <div className="owner-orders-list">
          {filtered.map((order) => {
            const isCompleted = order.status === "completed";
            const isCancelled = order.status === "cancelled";
            const isDeclined = order.status === "declined";
            const isFailed = isCancelled || isDeclined;
            const isExpanded = expandedOrderId === order.id;

            return (
              <article
                key={order.id}
                className={`owner-order-card ${isCompleted ? "is-completed" : isFailed ? "is-failed" : ""}`}
              >
                <div className="owner-order-header">
                  <div className="owner-order-id-group">
                    <span className="owner-deal-id">
                      № TP-{String(order.id).padStart(4, "0")}
                    </span>
                    <span className={`owner-order-status-badge status-${order.status}`}>
                      {order.status === "completed"
                        ? "🏁 Поездка завершена"
                        : order.status === "paid"
                          ? "💳 Оплачено перевозчику"
                          : order.status === "approved"
                            ? "📄 Выставлен счёт"
                            : order.status === "pending"
                              ? "💬 В работе · Чат"
                              : order.status === "cancelled"
                                ? "✕ Отменена заказчиком"
                                : "✕ Отклонена перевозчиком"}
                    </span>
                    {order.isChildrenTrip && (
                      <span className="owner-opgd-badge">
                        <Baby size={12} /> Дети · ОПГД
                      </span>
                    )}
                    {order.hasAttachment && (
                      <span className="owner-doc-badge">
                        <FileText size={12} /> Документы / Счёт
                      </span>
                    )}
                  </div>
                  <div className="owner-order-header-right">
                    <strong className="owner-order-amount">{money(order.amount)}</strong>
                    <time className="owner-order-date">
                      {new Date(order.createdAt).toLocaleDateString("ru-RU", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </time>
                  </div>
                </div>

                {/* Основные параметры поездки */}
                <div className="owner-order-body-grid">
                  <div className="owner-order-route-block">
                    <h3>
                      {order.origin} <ArrowRight size={16} /> {order.destination}
                    </h3>
                    <div className="owner-order-route-details">
                      <span>
                        <CalendarDays size={14} /> Дата поездки: <b>{order.tripDate}</b> в{" "}
                        <b>{order.tripTime}</b>
                      </span>
                      <span>
                        <UsersRound size={14} /> Пассажиров: <b>{order.passengers} чел.</b>
                      </span>
                    </div>
                    {order.notes && (
                      <p className="owner-order-notes">
                        <b>Комментарий к заявке:</b> {order.notes}
                      </p>
                    )}
                  </div>

                  <div className="owner-order-parties-block">
                    <div className="owner-party-col">
                      <span className="owner-party-label">Заказчик:</span>
                      <strong>{order.contactName}</strong>
                      <a href={`tel:${order.phone.replace(/\D/g, "")}`}>
                        <Phone size={12} /> {order.phone}
                      </a>
                      {order.email && <small>{order.email}</small>}
                      {order.organization && <i>{order.organization}</i>}
                    </div>

                    <div className="owner-party-col">
                      <span className="owner-party-label">Перевозчик:</span>
                      <strong>{order.carrierName}</strong>
                      {order.carrierInn && <small>ИНН: {order.carrierInn}</small>}
                      {order.carrierPhone && (
                        <a href={`tel:${order.carrierPhone.replace(/\D/g, "")}`}>
                          <Phone size={12} /> {order.carrierPhone}
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Блок фиксации несостоявшейся поездки */}
                {isFailed && (
                  <div className="owner-failure-reason-box">
                    <div className="owner-failure-head">
                      {isCancelled ? <XCircle size={16} /> : <AlertTriangle size={16} />}
                      <strong>
                        {isCancelled
                          ? "Поездка не состоялась: заказчик отменил заявку"
                          : "Поездка не состоялась: перевозчик отклонил заказ"}
                      </strong>
                    </div>
                    <p className="owner-failure-text">
                      <b>Зафиксированная причина:</b>{" "}
                      {order.failureReason ||
                        order.cancelReason ||
                        order.declineReason ||
                        "Причина не указана (сделка закрыта сторонами в чате)"}
                    </p>
                  </div>
                )}

                {/* Блок завершённой поездки с оценкой качества */}
                {isCompleted && (
                  <div className="owner-completed-box">
                    <div className="owner-completed-head">
                      <CheckCircle2 size={16} />
                      <strong>Рейс успешно выполнен и подтверждён</strong>
                      {order.completedAt && (
                        <small>
                          {new Date(order.completedAt).toLocaleString("ru-RU", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </small>
                      )}
                    </div>

                    {order.review ? (
                      <div className="owner-order-review-card">
                        <div className="owner-review-stars-row">
                          <span className="owner-review-overall">
                            <Star size={14} fill="currentColor" /> {order.review.overall} из 5
                          </span>
                          <span className="owner-review-breakdown">
                            Чистота: <b>{order.review.cleanliness}</b> · Вождение:{" "}
                            <b>{order.review.driving}</b> · Сервис:{" "}
                            <b>{order.review.politeness}</b> · Точность:{" "}
                            <b>{order.review.punctuality}</b>
                          </span>
                        </div>
                        {order.review.comment && (
                          <p className="owner-review-text">«{order.review.comment}»</p>
                        )}
                      </div>
                    ) : (
                      <p className="owner-order-pending-review">
                        Заказчик ещё не опубликовал отзыв об этой поездке.
                      </p>
                    )}
                  </div>
                )}

                {/* Футер карточки: переписка и действия владельца */}
                <div className="owner-order-footer">
                  <button
                    type="button"
                    className="owner-btn-expand-chat"
                    onClick={() =>
                      setExpandedOrderId((prev) => (prev === order.id ? null : order.id))
                    }
                  >
                    <MessageSquareText size={14} />
                    {isExpanded ? "Скрыть переписку" : `История чата (${order.messagesCount})`}
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>

                  <div className="owner-order-admin-actions">
                    {!isCompleted && (
                      <button
                        type="button"
                        className="owner-act-btn success"
                        disabled={busy}
                        onClick={() => updateStatus(order.id, "completed")}
                        title="Отметить поездку завершённой"
                      >
                        <Check size={13} /> Завершить
                      </button>
                    )}
                    {isFailed && (
                      <button
                        type="button"
                        className="owner-act-btn"
                        disabled={busy}
                        onClick={() => updateStatus(order.id, "pending")}
                        title="Вернуть сделку в работу"
                      >
                        Вернуть в работу
                      </button>
                    )}
                    {!isFailed && !isCompleted && (
                      <>
                        <button
                          type="button"
                          className="owner-act-btn danger"
                          disabled={busy}
                          onClick={() => updateStatus(order.id, "cancelled")}
                          title="Отменить сделку"
                        >
                          Отменить
                        </button>
                        <button
                          type="button"
                          className="owner-act-btn danger"
                          disabled={busy}
                          onClick={() => updateStatus(order.id, "declined")}
                          title="Отклонить сделку"
                        >
                          Отклонить
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="owner-act-btn icon-only"
                      disabled={busy}
                      onClick={() => deleteOrder(order.id)}
                      title="Удалить сделку"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Развёрнутый чат переписки */}
                {isExpanded && (
                  <div className="owner-expanded-chat-box">
                    <div className="owner-expanded-chat-head">
                      <strong>
                        Полная история чата сделки (сообщений: {order.messages.length})
                      </strong>
                    </div>
                    {order.messages.length ? (
                      <div className="owner-expanded-msg-list">
                        {order.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`owner-msg-row role-${m.senderRole}`}
                          >
                            <div className="owner-msg-author">
                              <b>{m.senderName}</b>
                              <time>
                                {new Date(m.createdAt).toLocaleString("ru-RU", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                })}
                              </time>
                            </div>
                            <p className="owner-msg-body">{m.body}</p>

                            {m.offerAmount && (
                              <div className="owner-msg-invoice-tag">
                                <strong>Счёт: {money(m.offerAmount)}</strong>
                                {m.offerVat && <span>{m.offerVat}</span>}
                                {m.offerRequisites && (
                                  <small>Реквизиты: {m.offerRequisites}</small>
                                )}
                                {m.offerPurpose && (
                                  <small>Назначение: {m.offerPurpose}</small>
                                )}
                              </div>
                            )}

                            {m.attachmentUrl && (
                              <div className="owner-msg-file-tag">
                                <FileText size={14} />
                                <span>{m.attachmentName || "Документ"}</span>
                                <a
                                  href={m.attachmentUrl}
                                  download={m.attachmentName || "doc"}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Скачать
                                </a>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="owner-no-msgs">В этом заказе пока нет сообщений.</p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Дополнительный раздел: Биржа маршрутных тендеров (несостоявшийся / открытый спрос) */}
      <div className="owner-tenders-section-wrap">
        <button
          type="button"
          className="owner-tenders-toggle-btn"
          onClick={() => setShowTenders((v) => !v)}
        >
          <Megaphone size={16} />
          <span>
            Биржа заказов и спрос клиентов (тендеров: {tenders.length}, открыто:{" "}
            {stats?.openTendersCount ?? 0})
          </span>
          {showTenders ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showTenders && (
          <div className="owner-tenders-content">
            <p className="owner-tenders-intro">
              Здесь видны общие запросы, разосланные заказчиками в биржу. Если на
              тендер никто не откликнулся — это неудовлетворённый спрос, который
              помогает понять, каких автобусных парков не хватает платформе.
            </p>

            {tenders.length ? (
              <div className="owner-tenders-grid">
                {tenders.map((t) => (
                  <div
                    key={t.id}
                    className={`owner-tender-item ${t.status === "open" ? "is-open" : ""}`}
                  >
                    <div className="owner-tender-top">
                      <strong>
                        {t.origin} → {t.destination}
                      </strong>
                      <span className={`tender-pill ${t.status}`}>
                        {t.status === "open" ? "Открыт" : "Закрыт"}
                      </span>
                    </div>
                    <div className="owner-tender-info">
                      <span>Дата: {t.tripDate} в {t.tripTime}</span>
                      <span>Пассажиров: {t.passengers} чел.</span>
                      {t.targetBudget && <span>Бюджет: до {money(t.targetBudget)}</span>}
                      <span>Откликов перевозчиков: <b>{t.offersCount}</b></span>
                    </div>
                    <div className="owner-tender-contact">
                      <small>Заказчик: {t.contactName} ({t.phone})</small>
                      {t.notes && <p>«{t.notes}»</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="owner-empty">На бирже пока нет открытых тендеров.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

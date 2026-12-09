"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, BadgeCheck, CalendarDays, ChevronDown, CircleCheck, CircleX, Clock3, Download, FileText, Flag, MessageSquareText,
  RefreshCw, Search, Star, UsersRound, Wallet,
} from "lucide-react";
import type { DealStage } from "@/lib/owner-deals";

type Deal = {
  id: number; stage: DealStage; status: string; carrierId: number; carrierName: string; carrierConnected: boolean;
  customerName: string; customerEmail: string; phone: string; organization: string; origin: string; destination: string;
  tripDate: string; tripTime: string; passengers: number; isChildrenTrip: boolean; amount: number; listPrice: number; invoiceAt: string | null; reason: string | null;
  hadIssue: boolean; overdue: boolean; daysSinceTrip: number | null; rating: number | null; reviewComment: string | null;
  messages: number; files: number; lastMessage: { role: string; text: string; at: string } | null;
  createdAt: string; updatedAt: string; paymentReportedAt: string | null; carrierCompletedAt: string | null; completedAt: string | null; issueAt: string | null;
};
type Report = {
  deals: Deal[];
  stats: {
    total: number; active: number; byStage: Record<DealStage, number>; completionRate: number | null; cancelRate: number | null;
    turnover: number; completedTurnover: number; averageCheck: number; overdue: number; issuesTotal: number;
    ratedShare: number | null; averageRating: number | null; passengersCarried: number;
  };
  carriers: { carrierId: number; carrierName: string; connected: boolean; deals: number; completed: number; cancelled: number; declined: number; issues: number; turnover: number; completionRate: number | null; averageRating: number | null }[];
  months: { month: string; created: number; completed: number; cancelled: number; turnover: number }[];
  generatedAt: string;
};
type Detail = {
  messages: { id: number; senderRole: string; senderName: string; body: string; offerAmount: number | null; offerRequisites: string | null; offerPaymentUrl: string | null; createdAt: string;
    attachments: { id: string; fileName: string; sizeBytes: number; url: string }[] }[];
};

const LABEL: Record<DealStage, string> = {
  new: "Ждёт ответа", invoiced: "Счёт выставлен", payment_reported: "Оплата на проверке", paid: "Оплачена",
  awaiting_confirmation: "Ждёт подтверждения", issue: "Проблема", completed: "Состоялась", cancelled: "Отменена заказчиком", declined: "Отклонена перевозчиком",
};
const FILTERS: { key: string; label: string; match: (d: Deal) => boolean }[] = [
  { key: "all", label: "Все", match: () => true },
  { key: "active", label: "В работе", match: (d) => ["new", "invoiced", "payment_reported", "paid"].includes(d.stage) },
  { key: "awaiting", label: "Ждут подтверждения", match: (d) => d.stage === "awaiting_confirmation" },
  { key: "completed", label: "Состоялись", match: (d) => d.stage === "completed" },
  { key: "issue", label: "Проблемы", match: (d) => d.stage === "issue" || d.hadIssue },
  { key: "failed", label: "Не состоялись", match: (d) => d.stage === "cancelled" || d.stage === "declined" },
  { key: "overdue", label: "Нужна проверка", match: (d) => d.overdue },
];
const rub = (v: number) => `${new Intl.NumberFormat("ru-RU").format(v)} ₽`;
const num = (id: number) => `TP-${String(id).padStart(4, "0")}`;
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }) : "—");
const monthName = (key: string) => new Date(`${key}-15T12:00:00`).toLocaleDateString("ru-RU", { month: "short", year: "2-digit" });

export default function OwnerDeals() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<number, Detail | "loading" | "error">>({});
  const [busy, setBusy] = useState(false);

  const fetchReport = useCallback(async () => {
    const response = await fetch("/api/owner/deals", { cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить сделки.");
    return await response.json() as Report;
  }, []);
  useEffect(() => {
    let alive = true;
    fetchReport().then((r) => { if (alive) setReport(r); }).catch(() => { if (alive) setError("Не удалось загрузить сделки."); });
    return () => { alive = false; };
  }, [fetchReport]);

  const refresh = async () => {
    setBusy(true); setError("");
    try { setReport(await fetchReport()); setDetails({}); } catch { setError("Не удалось обновить сделки."); } finally { setBusy(false); }
  };

  const toggle = async (id: number) => {
    if (openId === id) { setOpenId(null); return; }
    setOpenId(id);
    if (details[id] && details[id] !== "error") return;
    setDetails((d) => ({ ...d, [id]: "loading" }));
    try {
      const response = await fetch(`/api/owner/deals/${id}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const body = await response.json() as { deal: Detail };
      setDetails((d) => ({ ...d, [id]: body.deal }));
    } catch { setDetails((d) => ({ ...d, [id]: "error" })); }
  };

  const visible = useMemo(() => {
    if (!report) return [];
    const f = FILTERS.find((x) => x.key === filter) || FILTERS[0];
    const q = query.trim().toLowerCase();
    return report.deals.filter((d) => f.match(d) && (!q || [num(d.id), d.carrierName, d.customerName, d.customerEmail, d.origin, d.destination, d.phone, d.organization]
      .some((v) => v.toLowerCase().includes(q))));
  }, [report, filter, query]);

  if (!report) {
    return <div id="owner-deals" className="owner-card">{error ? <p className="owner-error">{error}</p> : <p>Загружаем сделки…</p>}</div>;
  }
  const s = report.stats;
  const maxMonth = Math.max(1, ...report.months.map((m) => Math.max(m.created, m.completed + m.cancelled)));

  return (
    <div id="owner-deals" className="owner-card owner-deals">
      <div className="od-head">
        <div>
          <h2>Сделки и поездки · {s.total}</h2>
          <p>Все заявки заказчиков перевозчикам: оплаты, подтверждённые и несостоявшиеся поездки, причины отмен и проблем.</p>
        </div>
        <div className="od-head-actions">
          <button type="button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={14} /> Обновить</button>
          <button type="button" className="od-primary" onClick={() => { window.location.href = "/api/owner/deals?format=csv"; }}><Download size={14} /> Выгрузить в Excel (CSV)</button>
        </div>
      </div>
      {error && <p className="owner-error">{error}</p>}

      <div className="od-kpis">
        <div><UsersRound size={16} /><span>В работе</span><strong>{s.active}</strong><small>из {s.total} сделок</small></div>
        <div className="ok"><CircleCheck size={16} /><span>Поездки состоялись</span><strong>{s.byStage.completed}</strong><small>{s.completionRate !== null ? `${s.completionRate}% закрытых сделок` : "пока нет закрытых"}</small></div>
        <div className="bad"><CircleX size={16} /><span>Не состоялись</span><strong>{s.byStage.cancelled + s.byStage.declined}</strong><small>отменил заказчик {s.byStage.cancelled} · отклонил перевозчик {s.byStage.declined}</small></div>
        <div className="warn"><Flag size={16} /><span>Проблемы</span><strong>{s.byStage.issue}</strong><small>открытых · всего жалоб {s.issuesTotal}</small></div>
        <div className="warn"><AlertTriangle size={16} /><span>Нужна проверка</span><strong>{s.overdue}</strong><small>поездка прошла ≥3 дней назад, сделка не закрыта</small></div>
        <div><Wallet size={16} /><span>Оборот перевозчиков</span><strong>{rub(s.turnover)}</strong><small>оплачено и завершено · средний чек {rub(s.averageCheck)}</small></div>
        <div><Star size={16} /><span>Оценка поездок</span><strong>{s.averageRating !== null ? s.averageRating.toFixed(1).replace(".", ",") : "—"}</strong><small>{s.ratedShare !== null ? `оценили ${s.ratedShare}% завершённых` : "нет оценок"}</small></div>
        <div><BadgeCheck size={16} /><span>Перевезено пассажиров</span><strong>{s.passengersCarried}</strong><small>по подтверждённым поездкам</small></div>
      </div>

      <div className="od-funnel" aria-label="Этапы сделок">
        {(Object.keys(LABEL) as DealStage[]).map((k) => (
          <div key={k} className={`od-stage od-stage-${k}`}><b>{s.byStage[k]}</b><span>{LABEL[k]}</span></div>
        ))}
      </div>

      <div className="od-toolbar">
        <div className="od-filters">
          {FILTERS.map((f) => {
            const n = report.deals.filter(f.match).length;
            return <button key={f.key} type="button" className={filter === f.key ? "active" : ""} onClick={() => setFilter(f.key)}>{f.label} <small>{n}</small></button>;
          })}
        </div>
        <label className="od-search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="№, маршрут, перевозчик, заказчик, телефон…" /></label>
      </div>

      <div className="od-list">
        {!visible.length && <div className="owner-empty">Сделок по этому фильтру нет.</div>}
        {visible.map((d) => {
          const detail = details[d.id];
          return (
            <div key={d.id} className={`od-deal ${openId === d.id ? "open" : ""}`}>
              <button type="button" className="od-row" onClick={() => void toggle(d.id)} aria-expanded={openId === d.id}>
                <span className="od-num">{num(d.id)}</span>
                <span className="od-route"><b>{d.origin} → {d.destination}</b><small><CalendarDays size={12} /> {d.tripDate} {d.tripTime} · {d.passengers} пасс.{d.isChildrenTrip ? " · дети" : ""}</small></span>
                <span className="od-parties"><b>{d.carrierName}</b><small>{d.customerName}{d.organization ? ` · ${d.organization}` : ""}</small></span>
                <span className="od-amount">{d.amount ? rub(d.amount) : <small title="Счёт ещё не выставлен — ориентировочный тариф из карточки">без счёта</small>}</span>
                <span className="od-badges">
                  <i className={`od-badge od-badge-${d.stage}`}>{LABEL[d.stage]}</i>
                  {d.overdue && <i className="od-badge od-badge-overdue">Нужна проверка</i>}
                  {d.rating !== null && <i className="od-badge od-badge-rating"><Star size={10} fill="currentColor" /> {d.rating.toFixed(1).replace(".", ",")}</i>}
                </span>
                <ChevronDown size={16} className="od-chevron" />
              </button>
              {d.reason && <p className={`od-reason ${d.stage === "issue" || d.hadIssue ? "issue" : ""}`}><b>{d.stage === "cancelled" || d.stage === "declined" ? "Причина:" : "Проблема:"}</b> {d.reason}</p>}

              {openId === d.id && (
                <div className="od-detail">
                  <div className="od-detail-grid">
                    <div className="od-timeline">
                      <h4>Хронология</h4>
                      <ol>
                        <li className="done"><span>Заявка создана</span><time>{dt(d.createdAt)}</time></li>
                        <li className={d.invoiceAt ? "done" : ""}><span>Счёт выставлен{d.amount ? ` · ${rub(d.amount)}` : ""}</span><time>{dt(d.invoiceAt)}</time></li>
                        <li className={d.paymentReportedAt ? "done" : ""}><span>Заказчик сообщил об оплате</span><time>{dt(d.paymentReportedAt)}</time></li>
                        <li className={d.status === "paid" || d.stage === "completed" ? "done" : ""}><span>Перевозчик подтвердил оплату</span></li>
                        <li className={d.carrierCompletedAt ? "done" : ""}><span>Перевозчик: рейс выполнен</span><time>{dt(d.carrierCompletedAt)}</time></li>
                        {d.issueAt && <li className="issue"><span>Заказчик сообщил о проблеме</span><time>{dt(d.issueAt)}</time></li>}
                        <li className={d.stage === "completed" ? "done" : d.stage === "cancelled" || d.stage === "declined" ? "fail" : ""}>
                          <span>{d.stage === "cancelled" ? "Отменена заказчиком" : d.stage === "declined" ? "Отклонена перевозчиком" : "Поездка подтверждена заказчиком"}</span>
                          <time>{d.stage === "completed" ? dt(d.completedAt) : d.stage === "cancelled" || d.stage === "declined" ? dt(d.updatedAt) : "—"}</time>
                        </li>
                      </ol>
                      <div className="od-contacts">
                        <span>Заказчик: <b>{d.customerName}</b></span>
                        {d.customerEmail && <a href={`mailto:${d.customerEmail}`}>{d.customerEmail}</a>}
                        <a href={`tel:${d.phone.replace(/[^\d+]/g, "")}`}>{d.phone}</a>
                        <span>Перевозчик: <b>{d.carrierName}</b>{d.carrierConnected ? "" : " · не подключил онлайн-кабинет"}</span>
                      </div>
                      {d.rating !== null && <div className="od-review"><Star size={13} fill="currentColor" /> {d.rating.toFixed(1).replace(".", ",")} — {d.reviewComment}</div>}
                    </div>
                    <div className="od-chat">
                      <h4><MessageSquareText size={14} /> Переписка · {d.messages} {d.files ? `· файлов ${d.files}` : ""}</h4>
                      {detail === "loading" || !detail ? <p className="od-muted">Загружаем переписку…</p>
                        : detail === "error" ? <p className="owner-error">Не удалось загрузить переписку.</p>
                          : (
                            <div className="od-messages">
                              {detail.messages.map((m) => (
                                <div key={m.id} className={`od-msg role-${m.senderRole}`}>
                                  <div><b>{m.senderRole === "customer" ? `Заказчик · ${m.senderName}` : m.senderRole === "carrier" ? `Перевозчик · ${m.senderName}` : "TransPort"}</b><time><Clock3 size={10} /> {dt(m.createdAt)}</time></div>
                                  <p>{m.body}</p>
                                  {m.offerAmount && <small className="od-invoice">Счёт: {rub(m.offerAmount)}{m.offerRequisites ? ` · ${m.offerRequisites}` : ""}</small>}
                                  {m.attachments.map((f) => <a key={f.id} className="od-file" href={f.url} download={f.fileName}><FileText size={12} /> {f.fileName}</a>)}
                                </div>
                              ))}
                            </div>
                          )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="od-bottom">
        <div className="od-carriers">
          <h3>Перевозчики по сделкам</h3>
          {!report.carriers.length ? <div className="owner-empty">Пока нет сделок.</div> : (
            <div className="od-table-wrap">
              <table className="od-table">
                <thead><tr><th>Перевозчик</th><th>Сделок</th><th>Состоялись</th><th>Не состоялись</th><th>Проблемы</th><th>Оборот</th><th>Оценка</th></tr></thead>
                <tbody>
                  {report.carriers.map((c) => (
                    <tr key={c.carrierId}>
                      <td><b>{c.carrierName}</b>{!c.connected && <small> · без кабинета</small>}</td>
                      <td>{c.deals}</td>
                      <td>{c.completed}{c.completionRate !== null ? <small> ({c.completionRate}%)</small> : null}</td>
                      <td>{c.cancelled + c.declined ? <span className="od-bad">{c.cancelled + c.declined}</span> : 0}{c.declined ? <small> · откл. {c.declined}</small> : null}</td>
                      <td>{c.issues ? <span className="od-warn">{c.issues}</span> : 0}</td>
                      <td>{c.turnover ? rub(c.turnover) : "—"}</td>
                      <td>{c.averageRating !== null ? `★ ${c.averageRating.toFixed(1).replace(".", ",")}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="od-months">
          <h3>Динамика за 6 месяцев</h3>
          <div className="od-bars">
            {report.months.map((m) => (
              <div key={m.month} className="od-bar" title={`Создано ${m.created} · состоялось ${m.completed} · не состоялось ${m.cancelled} · оборот ${rub(m.turnover)}`}>
                <div className="od-bar-cols">
                  <i className="created" style={{ height: `${(m.created / maxMonth) * 100}%` }} />
                  <i className="completed" style={{ height: `${(m.completed / maxMonth) * 100}%` }} />
                  <i className="cancelled" style={{ height: `${(m.cancelled / maxMonth) * 100}%` }} />
                </div>
                <span>{monthName(m.month)}</span>
                <small>{m.turnover ? rub(m.turnover) : ""}</small>
              </div>
            ))}
          </div>
          <div className="od-legend"><span><i className="created" /> создано</span><span><i className="completed" /> состоялось</span><span><i className="cancelled" /> не состоялось</span></div>
        </div>
      </div>
      <p className="od-muted od-generated">Данные на {dt(report.generatedAt)}. Оборот — суммы счетов перевозчиков по оплаченным и завершённым сделкам; оплата идёт напрямую перевозчику.</p>
    </div>
  );
}

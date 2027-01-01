"use client";
import Dispatch from "@/components/Dispatch";
import RouteRadar from "@/components/RouteRadar";

import {Invitations,Documents,Prices} from "./Operations";
import FleetMonitor from "@/components/FleetMonitor";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarDays, CircleAlert, CircleCheck, Clock3, Copy, CreditCard, Flag, MessageSquareText, PartyPopper, Search, Send, Star, UsersRound, X,
} from "lucide-react";
import { AttachmentList, FilePicker, PickedFiles, type DealAttachment } from "./DealFiles";
import RealReviews from "./RealReviews";

type Message = {
  id: number; senderRole: "customer" | "carrier" | "system"; senderName: string; body: string;
  offerAmount: number | null; offerPaymentUrl: string | null; offerRequisites: string | null;
  createdAt: string; attachments: DealAttachment[];
};
type Deal = {
  id: number; carrierId: number; carrierName: string; carrierUserId: string | null;
  origin: string; destination: string; tripDate: string; tripTime: string; passengers: number;
  status: "pending" | "approved" | "paid" | "completed" | "cancelled" | "declined"; amount: number;
  customerReportedPaidAt: string | null; carrierCompletedAt: string | null; completedAt: string | null;
  customerIssueAt: string | null; tripDayReached: boolean; reviewed: boolean; needsConfirm: boolean;
  createdAt: string; updatedAt: string; messages: Message[];
};

const STATUS_TEXT: Record<Deal["status"], string> = {
  pending: "Ждёт ответа перевозчика",
  approved: "Подтверждена",
  paid: "Оплачена",
  completed: "Завершена",
  declined: "Отклонена перевозчиком",
  cancelled: "Отменена",
};
const money = (v: number) => `${new Intl.NumberFormat("ru-RU").format(v)} ₽`;
const deal = (id: number) => `TP-${String(id).padStart(4, "0")}`;
const when = (iso: string) => new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });

async function fetchDeals(id?:number|null) {
  const response = await fetch("/api/orders"+(id?"?id="+id:""), { cache: "no-store" });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Не удалось загрузить заявки.");
  return (await response.json() as { orders: Deal[] }).orders;
}

export default function CustomerDeals({ autoOpenId, onFindCarrier,compact=false,onRead }: { compact?:boolean;onRead?:(id:number)=>void; autoOpenId?: number | null; onFindCarrier: () => void }) {
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [activeId, setActiveId] = useState<number | null>(autoOpenId ?? null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [payMode, setPayMode] = useState(false);
  const [issueMode, setIssueMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const apply = useCallback((list: Deal[] | null) => {
    if (!list) { setSignedOut(true); setDeals([]); return; }
    setDeals(list);
    setActiveId((prev) => (prev && list.some((d) => d.id === prev) ? prev : list[0]?.id ?? null));
  }, []);
  const only=compact?autoOpenId:null;
  const reload = useCallback(async () => apply(await fetchDeals(only)), [apply,only]);

  useEffect(() => {
    let alive = true;
    const tick = () => fetchDeals(only).then((list) => { if (alive) apply(list); }).catch(() => { if (alive) setError("Не удалось загрузить заявки."); });
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [apply,only]);

  const active = deals?.find((d) => d.id === activeId) || null;
  const last=active?.messages.filter(m=>m.senderRole==="carrier").at(-1)?.id;
  useEffect(()=>{if(!only||!last)return; void fetch("/api/customer",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"seen",id:only,message:last})}).then(r=>{if(r.ok)onRead?.(only)}).catch(()=>{})},[only,last,onRead]);
  const invoice = useMemo(() => [...(active?.messages || [])].reverse().find((m) => m.offerAmount) || null, [active]);
  const closed = active ? active.status === "cancelled" || active.status === "declined" : true;
  const canReportPaid = Boolean(active && invoice && active.status !== "paid" && active.status !== "completed" && !closed);
  const listBadge = (d: Deal) =>
    d.status === "completed" && !d.reviewed ? { text: "Оцените перевозчика", cls: "deal-status-attention" }
      : d.needsConfirm ? { text: "Подтвердите поездку", cls: "deal-status-attention" }
        : d.customerReportedPaidAt && (d.status === "approved" || d.status === "pending") ? { text: "Оплата на проверке", cls: `deal-status-${d.status}` }
          : { text: STATUS_TEXT[d.status], cls: `deal-status-${d.status}` };

  const post = async (action: "message" | "reportPaid" | "cancel" | "confirmTrip" | "reportIssue", done: string) => {
    if (!active) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const form = new FormData();
      form.set("action", action);
      form.set("body", text.trim());
      files.forEach((file) => form.append("files", file));
      const response = await fetch(`/api/orders/${active.id}`, { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || (response.status === 413 ? "Файлы слишком большие. Отправьте их по одному." : "Не удалось отправить."));
      setText(""); setFiles([]); setPayMode(false); setIssueMode(false);
      await reload();
      setNotice(done);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить.");
    } finally { setBusy(false); }
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (issueMode) { void post("reportIssue", "Перевозчик получил ваше сообщение о проблеме."); return; }
    void post(payMode ? "reportPaid" : "message", payMode ? "Перевозчик получил уведомление об оплате." : "Сообщение отправлено перевозчику.");
  };

  if (!deals) return <section className="orders-section"><div className="customer-deals-empty">{error||"Загружаем ваши заявки…"}</div></section>;

  return (
    <section className="orders-section customer-deals">
      {!compact&&<div className="page-intro">
        <span className="eyebrow dark-eyebrow"><span className="tiny-dot" /> СДЕЛКИ С ПЕРЕВОЗЧИКАМИ</span>
        <h1>Мои заявки и чаты</h1>
        <p>Здесь приходят ответы перевозчиков, счета с реквизитами и документы. Оплата производится напрямую перевозчику, без комиссии TransPort.</p>
      </div>}

      {!compact&&!signedOut && <><Dispatch role="customer" booked={id=>{setActiveId(id);setPayMode(false);setIssueMode(false);setFiles([]);void reload().catch(()=>setError("Обновите список заявок."))}}/><RouteRadar mode="customer" booked={id=>{setActiveId(id);setPayMode(false);setIssueMode(false);setFiles([]);void reload().catch(()=>setError("Обновите список заявок."))}}/><Invitations reload={reload}/><Prices/></>}
      {signedOut ? (
        <div className="customer-deals-empty"><MessageSquareText size={28} /><h3>Войдите, чтобы видеть свои заявки</h3>
          <a className="deal-pay-link" href="/account?mode=login&next=%2F%3Fview%3Dorders">Войти как заказчик</a></div>
      ) : !deals.length ? (
        <div className="customer-deals-empty"><MessageSquareText size={28} /><h3>Заявок пока нет</h3><p>ГЛОНАСС · После подтверждения заказа здесь можно будет отслеживать автобус, если перевозчик включит показ рейса.</p>
          <p>Выберите перевозчика в каталоге и нажмите «Написать / Заказать» — заявка и чат появятся здесь.</p>
          <button type="button" className="deal-pay-link" onClick={onFindCarrier}><Search size={14} /> Найти перевозчика</button></div>
      ) : (
        <div className={compact?"cd-single":"customer-deals-layout"}>
          {!compact&&<div className="customer-deals-list">
            {deals.map((d) => (
              <button key={d.id} type="button" className={`customer-deal-item ${d.id === activeId ? "active" : ""}`}
                onClick={() => { setActiveId(d.id); setPayMode(false); setIssueMode(false); setFiles([]); setError(""); setNotice(""); }}>
                <div><strong>№ {deal(d.id)}</strong><span className={`deal-status ${listBadge(d).cls}`}>{listBadge(d).text}</span></div>
                <b>{d.origin} → {d.destination}</b>
                {d.carrierUserId && (d.status === "approved" || d.status === "paid") && <small>ГЛОНАСС · Где мой автобус?</small>}
                <small>{d.carrierName} · {d.tripDate}{d.amount ? ` · ${money(d.amount)}` : ""}</small>
              </button>
            ))}
          </div>}

          {active && (
            <div className="customer-deal-panel">
              <div className="customer-deal-head">
                <div>
                  <span className="customer-deal-num">Сделка № {deal(active.id)} · {active.carrierName}</span>
                  <h3>{active.origin} → {active.destination}</h3>
                  <div className="customer-deal-meta">
                    <span><CalendarDays size={14} /> {active.tripDate} в {active.tripTime}</span>
                    <span><UsersRound size={14} /> {active.passengers} пасс.</span>
                    <span className={`deal-status deal-status-${active.status}`}>{STATUS_TEXT[active.status]}</span>
                  </div>
                </div>
                {!closed && active.status !== "paid" && active.status !== "completed" && (
                  <button type="button" className="customer-deal-cancel" disabled={busy}
                    onClick={() => { if (window.confirm("Отменить заявку? Перевозчик получит уведомление.")) void post("cancel", "Заявка отменена."); }}>
                    <X size={14} /> Отменить заявку
                  </button>
                )}
              </div>

              <Documents key={"d"+active.id} order={active.id} role="customer"/>
              {active.carrierUserId && (active.status === "approved" || active.status === "paid" || active.status === "completed") && <FleetMonitor key={active.id} role="customer" order={active.id} />}

              {!active.carrierUserId && (
                <div className="deal-paid-alert"><CircleAlert size={16} /><span>Этот перевозчик пока не подключил онлайн-кабинет TransPort, поэтому ответ в чате может не прийти. Свяжитесь с ним по телефону из карточки.</span></div>
              )}

              {active.needsConfirm && !issueMode && (
                <div className="deal-complete-card">
                  <PartyPopper size={22} />
                  <div>
                    <b>Поездка {active.tripDate} состоялась?</b>
                    <span>
                      {active.carrierCompletedAt ? `${active.carrierName} отметил рейс как выполненный. ` : ""}
                      {active.customerIssueAt ? "Вы сообщили о проблеме. Если вопрос решён, подтвердите поездку." : "Подтвердите, что всё прошло по договорённости, — и сможете оценить перевозчика."}
                    </span>
                  </div>
                  <div className="deal-complete-actions">
                    <button type="button" className="deal-pay-link" disabled={busy}
                      onClick={() => void post("confirmTrip", "Спасибо! Сделка завершена — оцените, пожалуйста, перевозчика.")}>
                      <CircleCheck size={14} /> Да, поездка состоялась
                    </button>
                    {!active.customerIssueAt && (
                      <button type="button" className="customer-deal-cancel" disabled={busy} onClick={() => { setIssueMode(true); setPayMode(false); setNotice(""); }}>
                        <Flag size={14} /> Нет, возникла проблема
                      </button>
                    )}
                  </div>
                </div>
              )}

              {active.status === "completed" && (
                active.reviewed ? (
                  <div className="deal-complete-card done">
                    <CircleCheck size={20} />
                    <div><b>Сделка завершена {active.completedAt ? new Date(active.completedAt).toLocaleDateString("ru-RU") : ""}</b><span>Спасибо за оценку! Её видят другие заказчики.</span></div>
                    <a className="customer-paid-btn" href={`/?carrier=${active.carrierId}&tab=reviews`}><Star size={14} /> Мой отзыв</a>
                  </div>
                ) : (
                  <div className="deal-rate-card">
                    <div className="deal-rate-head"><Star size={18} fill="currentColor" /><div><b>Как прошла поездка с {active.carrierName}?</b><span>Оцените перевозчика — это займёт минуту. Отзыв получит отметку «Поездка подтверждена».</span></div></div>
                    <RealReviews carrierId={active.carrierId} formOnly onChanged={() => { void reload(); setNotice("Спасибо за оценку!"); }} />
                  </div>
                )
              )}

              {invoice ? (
                <div className="deal-invoice customer-invoice">
                  <span className="customer-invoice-label">Счёт от перевозчика · {when(invoice.createdAt)}</span>
                  <strong>К оплате: {money(invoice.offerAmount!)}</strong>
                  {invoice.offerRequisites && (
                    <div className="customer-invoice-req">
                      <span className="deal-invoice-req">{invoice.offerRequisites}</span>
                      <button type="button" onClick={() => { void navigator.clipboard?.writeText(invoice.offerRequisites!); setNotice("Реквизиты скопированы."); }}>
                        <Copy size={13} /> Скопировать
                      </button>
                    </div>
                  )}
                  <div className="customer-invoice-actions">
                    {invoice.offerPaymentUrl && active.status !== "paid" && (
                      <a className="deal-pay-link" href={invoice.offerPaymentUrl} target="_blank" rel="noopener noreferrer nofollow"><CreditCard size={14} /> Оплатить по ссылке перевозчика</a>
                    )}
                    {canReportPaid && !active.customerReportedPaidAt && (
                      <button type="button" className="customer-paid-btn" onClick={() => { setPayMode(true); setNotice(""); }}><CircleCheck size={14} /> Я оплатил</button>
                    )}
                  </div>
                  {active.status === "paid" ? <p className="customer-invoice-state ok"><CircleCheck size={14} /> Перевозчик подтвердил получение оплаты.</p>
                    : active.customerReportedPaidAt ? <p className="customer-invoice-state"><Clock3 size={14} /> Вы сообщили об оплате {when(active.customerReportedPaidAt)}. Ждём подтверждения перевозчика.</p> : null}
                  <AttachmentList files={invoice.attachments} />
                </div>
              ) : !closed && (
                <p className="customer-invoice-wait"><Clock3 size={14} /> Перевозчик ещё не выставил счёт. Когда он это сделает, здесь появятся сумма, реквизиты и документы, а вам придёт письмо.</p>
              )}

              <div className="customer-deal-messages">
                {active.messages.map((m) => (
                  <div key={m.id} className={`customer-msg role-${m.senderRole}`}>
                    <div className="customer-msg-meta"><b>{m.senderRole === "customer" ? "Вы" : m.senderName}</b><span><Clock3 size={11} /> {when(m.createdAt)}</span></div>
                    <p>{m.body}</p>
                    {m.offerAmount && m.id !== invoice?.id && <small className="customer-msg-old">Предыдущий счёт: {money(m.offerAmount)}</small>}
                    {m.id !== invoice?.id && <AttachmentList files={m.attachments} />}
                  </div>
                ))}
              </div>

              {error && <p className="real-review-error" role="alert"><CircleAlert size={15} />{error}</p>}
              {notice && <p className="real-review-success" role="status">{notice}</p>}

              {!closed && (
                <form className="customer-deal-composer" onSubmit={send}>
                  {issueMode && (
                    <div className="customer-pay-box issue">
                      <b>Что пошло не так?</b>
                      <span>Опишите проблему: поездка не состоялась, опоздание, другой автобус… Перевозчик получит уведомление. При необходимости приложите фото или документы.</span>
                      <button type="button" className="customer-deal-cancel" onClick={() => setIssueMode(false)}>Отмена</button>
                    </div>
                  )}
                  {payMode && (
                    <div className="customer-pay-box">
                      <b>Сообщить об оплате {invoice?.offerAmount ? money(invoice.offerAmount) : ""}</b>
                      <span>Приложите платёжное поручение или чек (PDF, JPG, PNG) — перевозчику будет проще найти платёж.</span>
                      <button type="button" className="customer-deal-cancel" onClick={() => setPayMode(false)}>Отмена</button>
                    </div>
                  )}
                  <PickedFiles files={files} disabled={busy} onRemove={(i) => setFiles((list) => list.filter((_, index) => index !== i))} />
                  <div className="customer-deal-input">
                    <FilePicker files={files} onChange={setFiles} disabled={busy} onError={setError} label={payMode ? "Платёжка" : "Файл"} />
                    <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000}
                      placeholder={issueMode ? "Опишите проблему (минимум 10 символов)" : payMode ? "Комментарий к оплате (необязательно)" : "Напишите перевозчику: место подачи, багаж, вопросы…"} />
                    <button type="submit" className="deal-pay-link" disabled={busy || (issueMode ? text.trim().length < 10 : !payMode && !text.trim() && !files.length)}>
                      <Send size={14} /> {busy ? "Отправляем…" : issueMode ? "Сообщить о проблеме" : payMode ? "Сообщить об оплате" : "Отправить"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

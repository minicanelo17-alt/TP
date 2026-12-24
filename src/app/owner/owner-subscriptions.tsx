"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Gift, RefreshCw, Search, Undo2 } from "lucide-react";

const PLAN_NAME = { base: "Старт", business: "Бизнес", premium: "Премиум" } as const;
type History = { id: string; source: "paid" | "promo" | "grant"; plan?: keyof typeof PLAN_NAME; status: string; months: number; amountRub: number; note: string | null; paidAt: string | null; startsAt: string | null; endsAt: string | null };
type Carrier = { userId: string; companyName: string; contactName: string; email: string; inn: string; profileStatus: string; registeredAt: string; activeUntil: string | null; waitingMonths: number; history: History[] };

const PROFILE: Record<string, string> = { none: "Анкета не заполнена", draft: "Черновик анкеты", pending_review: "На проверке", approved: "Опубликован", rejected: "Отклонён" };
const SOURCE: Record<History["source"], string> = { paid: "Оплата ЮKassa", promo: "Акция", grant: "Выдано владельцем" };
const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ru-RU") : "—");

async function fetchCarriers() {
  const response = await fetch("/api/owner/subscriptions", { cache: "no-store" });
  if (!response.ok) throw new Error("Не удалось загрузить подписки.");
  return (await response.json() as { carriers: Carrier[] }).carriers;
}

export default function OwnerSubscriptions({ onChanged }: { onChanged?: () => void }) {
  const [carriers, setCarriers] = useState<Carrier[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [months, setMonths] = useState(3);
  const [plan, setPlan] = useState<"base" | "business" | "premium">("business");
  const [note, setNote] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let alive = true;
    fetchCarriers().then((list) => { if (alive) setCarriers(list); }).catch(() => { if (alive) setError("Не удалось загрузить подписки."); });
    return () => { alive = false; };
  }, []);
  const reload = useCallback(async () => { setCarriers(await fetchCarriers()); onChanged?.(); }, [onChanged]);

  const post = async (body: object, done: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Не удалось выполнить действие.");
      await reload();
      setNotice(typeof result.endsAt === "string" ? `${done} Действует до ${d(result.endsAt)}.` : result.startsAt === null && "startsAt" in result ? `${done} Срок начнётся после публикации анкеты.` : done);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Ошибка."); }
    finally { setBusy(false); }
  };

  const grant = (event: FormEvent) => {
    event.preventDefault();
    if (!selected) { setError("Выберите перевозчика."); return; }
    void post({ action: "grant", userId: selected, months, note, plan }, `Бесплатный период ${months} мес. на тарифе «${PLAN_NAME[plan]}» выдан.`);
    setNote("");
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (carriers || []).filter((c) => !q || [c.companyName, c.email, c.inn, c.contactName].some((v) => v.toLowerCase().includes(q)));
  }, [carriers, query]);

  return (
    <div id="owner-subscriptions" className="owner-card owner-subs">
      <div className="os-head">
        <div><h2>Подписки перевозчиков{carriers ? ` · ${carriers.length}` : ""}</h2>
          <p>Статус размещения каждого перевозчика. Выдайте бесплатный период — он добавится после текущей подписки, а если анкета ещё не опубликована, начнётся с момента публикации.</p></div>
        <button type="button" className="os-ghost" disabled={busy} onClick={() => void reload().catch(() => setError("Не удалось обновить."))}><RefreshCw size={14} /> Обновить</button>
      </div>

      <form className="os-grant" onSubmit={grant}>
        <div className="os-grant-title"><Gift size={16} /> Выдать бесплатный период</div>
        <select value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Перевозчик">
          <option value="">Выберите перевозчика…</option>
          {(carriers || []).map((c) => <option key={c.userId} value={c.userId}>{c.companyName}{c.inn ? ` · ИНН ${c.inn}` : ""} · {c.email}</option>)}
        </select>
        <select className="os-months" value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="Срок">
          {[1, 2, 3, 6, 12, 24].map((m) => <option key={m} value={m}>{m === 12 ? "1 год" : m === 24 ? "2 года" : `${m} мес.`}</option>)}
        </select>
        <select className="os-months" value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)} aria-label="Тариф">
          <option value="base">Старт</option><option value="business">Бизнес</option><option value="premium">Премиум</option>
        </select>
        <input className="os-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Комментарий (например: партнёр, компенсация)" />
        <button type="submit" className="os-primary" disabled={busy}>Выдать бесплатно</button>
      </form>
      {error && <p className="owner-error">{error}</p>}
      {notice && <p className="owner-save-notice" role="status">{notice}</p>}

      <label className="os-search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по компании, ИНН, email" /></label>
      {!carriers ? <p>Загружаем…</p> : !visible.length ? <div className="owner-empty">Перевозчиков пока нет.</div> : (
        <div className="os-table-wrap">
          <table className="os-table">
            <thead><tr><th>Компания</th><th>Анкета</th><th>Размещение</th><th>История</th><th /></tr></thead>
            <tbody>
              {visible.map((c) => {
                const active = c.activeUntil;
                return [
                  <tr key={c.userId}>
                    <td><b>{c.companyName}</b><small>{c.inn ? `ИНН ${c.inn} · ` : ""}{c.email}</small></td>
                    <td><span className={`os-pill os-${c.profileStatus}`}>{PROFILE[c.profileStatus] || c.profileStatus}</span></td>
                    <td>{active ? <span className="os-ok">до {d(active)}</span> : <span className="os-muted">нет активного</span>}
                      {c.waitingMonths > 0 && <small>+{c.waitingMonths} мес. начнётся после публикации</small>}</td>
                    <td><button type="button" className="os-link" onClick={() => setOpenId(openId === c.userId ? null : c.userId)}>{c.history.length} {c.history.length === 1 ? "запись" : "записей"}</button></td>
                    <td><button type="button" className="os-ghost" onClick={() => { setSelected(c.userId); window.scrollTo({ top: (document.getElementById("owner-subscriptions")?.offsetTop || 0) - 20, behavior: "smooth" }); }}><Gift size={13} /> Выдать</button></td>
                  </tr>,
                  openId === c.userId && (
                    <tr key={`${c.userId}-h`} className="os-history"><td colSpan={5}>
                      {!c.history.length ? <span className="os-muted">Оплат и выданных периодов нет.</span> : (
                        <ul>{c.history.map((h) => (
                          <li key={h.id} className={h.status !== "succeeded" ? "off" : ""}>
                            <b>{SOURCE[h.source]}</b>{h.plan ? ` · «${PLAN_NAME[h.plan]}»` : ""} · {h.months} мес.{h.amountRub ? ` · ${h.amountRub.toLocaleString("ru-RU")} ₽` : " · бесплатно"}
                            {" · "}{h.status === "succeeded" ? (h.startsAt ? `${d(h.startsAt)} — ${d(h.endsAt)}` : "начнётся после публикации") : h.status === "pending" ? "ожидает оплаты" : "отменено"}
                            {h.note && <em> · {h.note}</em>}
                            {h.source === "grant" && h.status === "succeeded" && (
                              <button type="button" className="os-link danger" disabled={busy}
                                onClick={() => { if (window.confirm("Отменить выданный бесплатный период?")) void post({ action: "revoke", paymentId: h.id }, "Выданный период отменён."); }}>
                                <Undo2 size={12} /> отменить
                              </button>
                            )}
                          </li>
                        ))}</ul>
                      )}
                    </td></tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

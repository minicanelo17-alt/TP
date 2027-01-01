"use client";
import Dispatch from "@/components/Dispatch";
import RouteRadar from "@/components/RouteRadar";
import {Prices} from "@/components/Operations";

import FleetMonitor from "@/components/FleetMonitor";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, BusFront, CircleAlert, LockKeyhole, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import type { OwnerAnalytics } from "@/lib/owner-analytics-types";
import RealAnalytics from "./real-analytics";
import LegacyOwnerTools from "./legacy-owner-tools";
import OwnerModeration from "./owner-moderation";
import OwnerDeals from "./owner-deals";
import OwnerSubscriptions from "./owner-subscriptions";

type Entry = { id: number; name: string; model: string; image: string; hidden: boolean; demo: boolean };
type OwnerReview = { id: string; author: string; carrierName: string; comment: string; cleanliness: number; driving: number; politeness: number; punctuality: number; createdAt: string };
type Pricing = { priceRub: number; businessRub: number; premiumRub: number; promotion: { enabled: boolean; limit: number; claimed: number; remaining: number; months: number } };

export default function OwnerDashboard() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [reviews, setReviews] = useState<OwnerReview[]>([]);
  const [analytics, setAnalytics] = useState<OwnerAnalytics | null>(null);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [priceDraft, setPriceDraft] = useState(4990);
  const [promoDraft, setPromoDraft] = useState(true);
  const [promoMonthsDraft, setPromoMonthsDraft] = useState(3);
  const [businessDraft, setBusinessDraft] = useState(14990);
  const [premiumDraft, setPremiumDraft] = useState(29990);
  const [promoLimitDraft, setPromoLimitDraft] = useState(10);
  const [notice, setNotice] = useState("");
  const [toolsVersion, setToolsVersion] = useState(0);

  const load = useCallback(async () => {
    const session = await fetch("/api/owner/session", { cache: "no-store" }).then((res) => res.json());
    setConfigured(Boolean(session.configured));
    setLoggedIn(Boolean(session.loggedIn));
    if (session.loggedIn) {
      await fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ view: "owner" }) }).catch(() => {});
      const [response, reviewResponse, priceResponse, analyticsResponse] = await Promise.all([
        fetch("/api/owner/catalog", { cache: "no-store" }),
        fetch("/api/owner/reviews", { cache: "no-store" }),
        fetch("/api/owner/pricing", { cache: "no-store" }),
        fetch("/api/owner/analytics", { cache: "no-store" }),
      ]);
      if (!response.ok || !reviewResponse.ok || !priceResponse.ok || !analyticsResponse.ok) throw new Error("Не удалось загрузить данные кабинета.");
      setEntries((await response.json()).entries);
      setReviews((await reviewResponse.json()).reviews);
      const data = await priceResponse.json() as Pricing;
      setPricing(data);
      setPriceDraft(data.priceRub);
      setPromoDraft(data.promotion.enabled);
      setPromoMonthsDraft(data.promotion.months);
      setBusinessDraft(data.businessRub);
      setPremiumDraft(data.premiumRub);
      setPromoLimitDraft(data.promotion.limit);
      setAnalytics(await analyticsResponse.json() as OwnerAnalytics);
    }
  }, []);

  useEffect(() => { load().catch(() => setError("Не удалось загрузить кабинет.")).finally(() => setLoading(false)); }, [load]);

  const dashboardReady = loggedIn && !loading && analytics !== null && pricing !== null;
  useEffect(() => {
    if (!dashboardReady || !window.location.hash.startsWith("#owner-")) return;
    const section = document.getElementById(window.location.hash.slice(1));
    if (!section) return;
    // A direct link can load before authenticated sections have been rendered.
    const frame = window.requestAnimationFrame(() => section.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [dashboardReady]);

  useEffect(() => {
    if (!loggedIn) return;
    const timer = window.setInterval(() => {
      fetch("/api/owner/analytics", { cache: "no-store" }).then(async (response) => {
        if (response.ok) setAnalytics(await response.json() as OwnerAnalytics);
      }).catch(() => {});
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [loggedIn]);

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/owner/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login: form.get("login"), password: form.get("password") }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось войти.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Ошибка входа."); }
    finally { setBusy(false); }
  };

  const savePricing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/pricing", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceRub: priceDraft, promoEnabled: promoDraft, promoMonths: promoMonthsDraft, promoLimit: promoLimitDraft, businessRub: businessDraft, premiumRub: premiumDraft }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить тариф.");
      await load(); setNotice("Цена подписки и настройки акции сохранены.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось сохранить тариф."); }
    finally { setBusy(false); }
  };

  const remove = async (entry: Entry) => {
    if (!window.confirm(`Убрать «${entry.name}» из публичного каталога? Компания больше не будет доступна в поиске.`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/owner/catalog", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось удалить компанию.");
      await load();
      setToolsVersion((v) => v + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Ошибка удаления."); }
    finally { setBusy(false); }
  };

  const removeReview = async (review: OwnerReview) => {
    if (!window.confirm(`Удалить отзыв пользователя «${review.author}» о компании «${review.carrierName}»?`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/owner/reviews", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: review.id }) });
      if (!response.ok) throw new Error("Не удалось удалить отзыв.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Ошибка удаления."); }
    finally { setBusy(false); }
  };

  return <div className="owner-page">
    <header className="owner-header"><a href="/" className="owner-logo"><img src="/tp-mark.svg" alt="" /> TransPort<span>.</span></a><a href="/" className="owner-return"><ArrowLeft size={16} /> На сайт</a></header>
    <main className="owner-main">
      <div className="owner-title"><span><ShieldCheck size={16} /> ЗАКРЫТЫЙ ДОСТУП</span><h1>Кабинет владельца</h1><p>Аналитика, каталог и подписка, отзывы, реклама, шапка сайта, реквизиты, бухгалтерия и поддержка — всё в одной панели, изменения сразу видны на сайте.</p></div>
      {error && <div className="owner-error" role="alert"><CircleAlert size={17} /> {error}</div>}
      {loading ? <div className="owner-card">Проверяем доступ…</div> : !configured ? <div className="owner-card"><LockKeyhole size={29} /><h2>Вход владельца не настроен</h2><p>Для входа задайте в Amvera PLATFORM_ADMIN_LOGIN (логин) и PLATFORM_ADMIN_KEY (новый случайный пароль не менее 24 символов).</p></div> : !loggedIn ? <div className="owner-card owner-login"><LockKeyhole size={30} /><h2>Вход для владельца</h2><p>Это отдельная защищённая ссылка. Регистрация заказчиков и перевозчиков не даёт доступа сюда.</p><form onSubmit={login}><label>Логин администратора<input name="login" type="text" autoComplete="username" required minLength={3} maxLength={100} placeholder="Ваш логин" /></label><label>Пароль администратора<input name="password" type="password" autoComplete="current-password" required minLength={24} placeholder="Введите пароль" /></label><button disabled={busy}>{busy ? "Проверяем…" : "Войти в кабинет"}</button></form></div> : <>
        <div className="owner-topline"><div><strong>{entries.filter((e) => !e.hidden).length}</strong> компаний в публичном каталоге · <strong>{entries.filter((e) => e.hidden).length}</strong> скрыто</div><button disabled={busy} onClick={async () => { await fetch("/api/owner/session", { method: "DELETE" }); setLoggedIn(false); setEntries([]); setAnalytics(null); }}><LogOut size={15} /> Выйти</button></div>
        <nav className="owner-tabs" aria-label="Разделы кабинета владельца"><a href="#owner-analytics">Аналитика и онлайн</a><a href="#owner-monitoring">ГЛОНАСС и заявки ТС</a><a href="#dispatch">Диспетчерская</a><a href="#owner-radar">Радар рейсов</a><a href="#owner-deals">Сделки и поездки</a><a href="#owner-pricing">Подписка и акция</a><a href="#owner-subscriptions">Подписки перевозчиков</a><a href="#owner-catalog">Перевозчики</a><a href="#owner-reviews">Отзывы</a><a href="#owner-applications">Анкеты перевозчиков</a><a href="#owner-support">Обращения с сайта</a><a href="#owner-tools">Реклама, бухгалтерия, шапка, реквизиты</a></nav>
        {analytics && <RealAnalytics data={analytics} refresh={() => { void load().catch(() => setError("Не удалось обновить аналитику.")); }} />}
        <FleetMonitor role="owner" />
        <Dispatch role="owner"/><div id="owner-radar"><RouteRadar mode="owner"/></div><Prices/><OwnerDeals />
        {pricing && <div id="owner-pricing" className="owner-card owner-pricing"><h2>Подписка и акция для первых компаний</h2><p>Цена применяется только к новым платежам. Уже созданные счета сохраняют прежнюю сумму.</p><form onSubmit={savePricing} className="op-form">
          <div className="op-group-title">Тарифы перевозчиков, ₽ в месяц</div>
          <div className="op-fields">
            {([["Старт", priceDraft, setPriceDraft, "Карточка, заявки, аналитика 7 дней"], ["Бизнес", businessDraft, setBusinessDraft, "Письма о заявках биржи, выше в поиске"], ["Премиум", premiumDraft, setPremiumDraft, "Первые позиции и золотой бейдж"]] as const).map(([name, value, set, hint]) => (
              <label key={name} className={`op-field op-plan-${name === "Премиум" ? "premium" : name === "Бизнес" ? "business" : "base"}`}><span>Тариф «{name}»</span>
                <div className="op-input"><input type="number" min="100" max="1000000" step="1" value={value} onChange={(e) => set(Number(e.target.value))} required /><em>₽ / мес</em></div>
                <small>{hint}</small></label>
            ))}
          </div>
          <div className="op-group-title">Акция для новых компаний</div>
          <div className="op-fields op-fields-2">
            <label className="op-field"><span>Бесплатный период (тариф «Бизнес»)</span>
              <div className="op-input"><input type="number" min="1" max="24" step="1" value={promoMonthsDraft} onChange={(e) => setPromoMonthsDraft(Number(e.target.value))} required /><em>мес.</em></div>
              <div className="op-chips" role="group" aria-label="Быстрый выбор срока">{[1, 3, 6, 12].map((m) => <button type="button" key={m} className={promoMonthsDraft === m ? "active" : ""} onClick={() => setPromoMonthsDraft(m)}>{m} мес</button>)}</div></label>
            <label className="op-field"><span>Мест по акции</span>
              <div className="op-input"><input type="number" min="0" max="10000" step="1" value={promoLimitDraft} onChange={(e) => setPromoLimitDraft(Number(e.target.value))} required /><em>компаний</em></div>
              <small>Одно место на один ИНН</small></label>
          </div>
          <div className="op-bottom">
            <label className="op-switch"><input type="checkbox" checked={promoDraft} onChange={(e) => setPromoDraft(e.target.checked)} /><i aria-hidden="true" /><span>{promoDraft ? `Акция включена: ${promoMonthsDraft} мес. бесплатно первым ${promoLimitDraft} компаниям` : "Акция выключена"}</span></label>
            <div className="op-counter"><b>{pricing.promotion.claimed} из {pricing.promotion.limit}</b><span>мест занято · осталось {pricing.promotion.remaining}. Срок начнётся после публикации анкеты.</span></div>
            <button type="submit" className="op-save" disabled={busy}>Сохранить</button>
          </div>
        </form>{notice && <p className="owner-save-notice" role="status">{notice}</p>}</div>}
        <OwnerSubscriptions onChanged={() => { void load(); }} />
        <div id="owner-catalog" className="owner-card"><h2>Перевозчики в каталоге</h2><p>Тестовые компании можно убрать из общего поиска. Изменение действует для всех посетителей и сохраняется в базе.</p><div className="owner-list">{entries.filter((e) => !e.hidden).length ? entries.filter((e) => !e.hidden).map((entry) => <div className="owner-entry" key={entry.id}><img src={entry.image} alt="" /><div><strong>{entry.name}</strong><small>{entry.model} {entry.demo && "· демо"}</small></div><button disabled={busy} onClick={() => void remove(entry)}><Trash2 size={15} /> Удалить</button></div>) : <div className="owner-empty"><BusFront size={24} /> В каталоге пока нет компаний.</div>}</div></div>
        <div id="owner-reviews" className="owner-card"><h2>Отзывы заказчиков · {reviews.length}</h2><p>Комментарии зарегистрированных пользователей. Реальные поездки пока не подтверждаются системой.</p><div className="owner-list">{reviews.length ? reviews.map((review) => <div className="owner-entry owner-review" key={review.id}><div><strong>{review.author} → {review.carrierName}</strong><small>Чистота {review.cleanliness} · Вождение {review.driving} · Вежливость {review.politeness} · Подача {review.punctuality}</small><p>{review.comment}</p></div><button disabled={busy} onClick={() => void removeReview(review)}><Trash2 size={15} /> Удалить</button></div>) : <div className="owner-empty">Отзывов пока нет.</div>}</div></div>
        <OwnerModeration onChanged={() => { void load(); setToolsVersion((v) => v + 1); }} />
        <LegacyOwnerTools refreshKey={toolsVersion} />
      </>}
    </main>
  </div>;
}

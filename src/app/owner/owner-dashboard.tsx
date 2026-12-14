"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, BusFront, CircleAlert, LockKeyhole, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import type { OwnerAnalytics } from "@/lib/owner-analytics-types";
import RealAnalytics from "./real-analytics";
import LegacyOwnerTools from "./legacy-owner-tools";
import OwnerModeration from "./owner-moderation";
import OwnerMailPanel from "./owner-mail-panel";
import OwnerOrdersPanel from "./owner-orders-panel";

type Entry = { id: number; name: string; model: string; image: string; hidden: boolean; demo: boolean };
type OwnerReview = { id: string; author: string; carrierName: string; comment: string; cleanliness: number; driving: number; politeness: number; punctuality: number; createdAt: string };
type Pricing = {
  priceRub: number;
  promotion: { enabled: boolean; limit: number; claimed: number; remaining: number; months: number };
  yookassa?: {
    configured: boolean;
    shopId: string | null;
    vatCode: string | null;
    webhookUrl: string;
  };
};

type CarrierSubItem = {
  userId: string;
  companyName: string;
  inn: string;
  phone: string;
  email: string;
  registeredAt: string;
  profileStatus: string;
  hasActiveSubscription: boolean;
  subscriptionSource: string | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
  daysLeft: number;
};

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
  const [promoLimitDraft, setPromoLimitDraft] = useState(10);
  const [carriersSubs, setCarriersSubs] = useState<CarrierSubItem[]>([]);
  const [selectedCarrierForGrant, setSelectedCarrierForGrant] = useState("");
  const [manualGrantMonths, setManualGrantMonths] = useState(3);
  const [notice, setNotice] = useState("");
  const [toolsVersion, setToolsVersion] = useState(0);

  const load = useCallback(async () => {
    const session = await fetch("/api/owner/session", { cache: "no-store" }).then((res) => res.json());
    setConfigured(Boolean(session.configured));
    setLoggedIn(Boolean(session.loggedIn));
    if (session.loggedIn) {
      await fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ view: "owner" }) }).catch(() => {});
      const [response, reviewResponse, priceResponse, analyticsResponse, subResponse] = await Promise.all([
        fetch("/api/owner/catalog", { cache: "no-store" }),
        fetch("/api/owner/reviews", { cache: "no-store" }),
        fetch("/api/owner/pricing", { cache: "no-store" }),
        fetch("/api/owner/analytics", { cache: "no-store" }),
        fetch("/api/owner/subscription", { cache: "no-store" }),
      ]);
      if (!response.ok || !reviewResponse.ok || !priceResponse.ok || !analyticsResponse.ok) throw new Error("Не удалось загрузить данные кабинета.");
      setEntries((await response.json()).entries);
      setReviews((await reviewResponse.json()).reviews);
      const data = await priceResponse.json() as Pricing;
      setPricing(data);
      setPriceDraft(data.priceRub);
      setPromoDraft(data.promotion.enabled);
      setPromoMonthsDraft(data.promotion.months || 3);
      setPromoLimitDraft(data.promotion.limit || 10);
      setAnalytics(await analyticsResponse.json() as OwnerAnalytics);
      if (subResponse.ok) {
        setCarriersSubs((await subResponse.json()).carriers || []);
      }
    }
  }, []);

  useEffect(() => { load().catch(() => setError("Не удалось загрузить кабинет.")).finally(() => setLoading(false)); }, [load]);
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
      const response = await fetch("/api/owner/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priceRub: priceDraft,
          promoEnabled: promoDraft,
          promoMonths: promoMonthsDraft,
          promoLimit: promoLimitDraft,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить тариф.");
      await load();
      setNotice("Тариф, срок бесплатного периода и лимит мест по акции успешно сохранены.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось сохранить тариф."); }
    finally { setBusy(false); }
  };

  const grantSubscription = async (userId: string, months: number) => {
    if (!userId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, months }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось выдать подписку.");
      setNotice(data.message || `Бесплатная подписка на ${months} мес. успешно выдана!`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка выдачи подписки.");
    } finally {
      setBusy(false);
    }
  };

  const revokeSubscription = async (userId: string, name: string) => {
    if (!window.confirm(`Аннулировать активную подписку компании «${name}»?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/subscription", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось аннулировать подписку.");
      setNotice("Подписка перевозчика аннулирована.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка аннулирования.");
    } finally {
      setBusy(false);
    }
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
        <nav className="owner-tabs" aria-label="Разделы кабинета владельца"><a href="#owner-analytics">Аналитика и онлайн</a><a href="#owner-orders">Поездки и сделки</a><a href="#owner-pricing">Подписка и акция</a><a href="#owner-catalog">Перевозчики</a><a href="#owner-reviews">Отзывы</a><a href="#owner-applications">Анкеты перевозчиков</a><a href="#owner-mail">Письма и пароли</a><a href="#owner-support">Обращения с сайта</a><a href="#owner-tools">Реклама, бухгалтерия, шапка, реквизиты</a></nav>
        {analytics && <RealAnalytics data={analytics} refresh={() => { void load().catch(() => setError("Не удалось обновить аналитику.")); }} />}
        <OwnerOrdersPanel />
        {pricing && (
          <div id="owner-pricing" className="owner-card owner-pricing">
            <h2>Подписка, онлайн-эквайринг ЮKassa и акция</h2>
            <p>
              Цена применяется к оплате подписки перевозчиками. Онлайн-приём банковских карт и СБП
              работает через официальный шлюз ЮKassa.
            </p>

            <div
              className={`owner-mail-state ${
                pricing.yookassa?.configured ? "ok" : "warn"
              }`}
              style={{ marginTop: 14 }}
            >
              <div>
                <strong>
                  {pricing.yookassa?.configured
                    ? `✓ Онлайн-эквайринг ЮKassa подключён (Shop ID: ${pricing.yookassa.shopId})`
                    : "ЮKassa ожидает ключей в переменных Амверы"}
                </strong>
                <small>
                  {pricing.yookassa?.configured
                    ? `Ставка НДС в чеках: код ${pricing.yookassa.vatCode || "1"} (без НДС) · Webhook: ${pricing.yookassa.webhookUrl}`
                    : `Для приёма оплат задайте в Амвере: YOOKASSA_SHOP_ID, YOOKASSA_SECRET_KEY, YOOKASSA_VAT_CODE=1. В ЛК ЮKassa укажите Webhook: ${pricing.yookassa?.webhookUrl || "https://transportforpassengers.ru/api/payments/yookassa"}`}
                </small>
              </div>
            </div>

            <form onSubmit={savePricing} className="owner-pricing-form-clean">
              <div className="pricing-settings-cards-grid">
                {/* 1. Тариф подписки */}
                <div className="pricing-setting-card">
                  <span className="setting-card-label">Тариф подписки</span>
                  <div className="setting-input-wrapper">
                    <input
                      type="number"
                      min="100"
                      max="1000000"
                      step="1"
                      value={priceDraft}
                      onChange={(e) => setPriceDraft(Number(e.target.value))}
                      required
                    />
                    <span className="setting-input-suffix">₽ / мес</span>
                  </div>
                  <span className="setting-card-hint">
                    Базовая стоимость размещения в каталоге для перевозчиков
                  </span>
                </div>

                {/* 2. Срок бесплатной акции */}
                <div className="pricing-setting-card">
                  <span className="setting-card-label">Срок бесплатной акции</span>
                  <div className="setting-input-wrapper">
                    <input
                      type="number"
                      min="1"
                      max="60"
                      value={promoMonthsDraft}
                      onChange={(e) => setPromoMonthsDraft(Number(e.target.value))}
                      required
                    />
                    <span className="setting-input-suffix">месяцев</span>
                  </div>
                  <div className="setting-pills-row">
                    {[1, 2, 3, 6, 12].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`setting-pill-btn ${promoMonthsDraft === m ? "active" : ""}`}
                        onClick={() => setPromoMonthsDraft(m)}
                      >
                        {m} мес
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Лимит мест по акции */}
                <div className="pricing-setting-card">
                  <span className="setting-card-label">Лимит мест по акции</span>
                  <div className="setting-input-wrapper">
                    <input
                      type="number"
                      min="1"
                      max="5000"
                      value={promoLimitDraft}
                      onChange={(e) => setPromoLimitDraft(Number(e.target.value))}
                      required
                    />
                    <span className="setting-input-suffix">компаний</span>
                  </div>
                  <span className="setting-card-hint">
                    Занято: <b>{pricing.promotion.claimed}</b> из <b>{pricing.promotion.limit}</b> мест (осталось {pricing.promotion.remaining})
                  </span>
                </div>
              </div>

              <div className="pricing-promo-toggle-bar">
                <label className="owner-promo-switch-clean">
                  <input
                    type="checkbox"
                    checked={promoDraft}
                    onChange={(e) => setPromoDraft(e.target.checked)}
                  />
                  <span>
                    <b>Акция бесплатного размещения включена:</b> новые перевозчики получают{" "}
                    <b>{promoMonthsDraft} мес. бесплатно</b> при регистрации (лимит {promoLimitDraft} мест)
                  </span>
                </label>

                <button type="submit" className="owner-pricing-save-btn" disabled={busy}>
                  {busy ? "Сохраняем…" : "Сохранить тариф и акцию"}
                </button>
              </div>
            </form>

            {/* Блок наделения перевозчиков бесплатной подпиской */}
            <div className="owner-grant-subscription-section">
              <div className="owner-grant-head">
                <h3>🎁 Наделить перевозчика бесплатной подпиской</h3>
                <p>
                  Вы можете вручную предоставить бесплатный период любой зарегистрированной компании
                  на любой срок (1, 2, 3, 6, 12 месяцев) или продлить уже действующую подписку.
                </p>
              </div>

              <div className="owner-grant-quick-form">
                <select
                  value={selectedCarrierForGrant}
                  onChange={(e) => setSelectedCarrierForGrant(e.target.value)}
                  className="owner-grant-select"
                >
                  <option value="">— Выберите перевозчика для выдачи —</option>
                  {carriersSubs.map((c) => (
                    <option key={c.userId} value={c.userId}>
                      {c.companyName} (ИНН: {c.inn}) · {c.hasActiveSubscription ? `Активна до ${c.periodEndsAt?.slice(0, 10)}` : "Не активна"}
                    </option>
                  ))}
                </select>

                <select
                  value={manualGrantMonths}
                  onChange={(e) => setManualGrantMonths(Number(e.target.value))}
                  className="owner-grant-months-select"
                >
                  <option value={1}>На 1 месяц</option>
                  <option value={2}>На 2 месяца</option>
                  <option value={3}>На 3 месяца</option>
                  <option value={6}>На 6 месяцев</option>
                  <option value={12}>На 1 год (12 мес.)</option>
                </select>

                <button
                  type="button"
                  className="owner-btn-grant"
                  disabled={busy || !selectedCarrierForGrant}
                  onClick={() => grantSubscription(selectedCarrierForGrant, manualGrantMonths)}
                >
                  Выдать бесплатную подписку
                </button>
              </div>

              {/* Реестр перевозчиков и их статуса подписки */}
              <div className="owner-carrier-subs-table-wrap">
                <table className="owner-carrier-subs-table">
                  <thead>
                    <tr>
                      <th>Компания / ИНН</th>
                      <th>Email</th>
                      <th>Статус подписки</th>
                      <th>Действует до</th>
                      <th style={{ textAlign: "right" }}>Продлить / Наделить</th>
                    </tr>
                  </thead>
                  <tbody>
                    {carriersSubs.length ? (
                      carriersSubs.map((c) => (
                        <tr key={c.userId}>
                          <td>
                            <strong>{c.companyName}</strong>
                            <small>ИНН: {c.inn} · {c.phone}</small>
                          </td>
                          <td>
                            <span>{c.email}</span>
                          </td>
                          <td>
                            {c.hasActiveSubscription ? (
                              <span className="owner-sub-badge active">
                                ✓ Активна ({c.subscriptionSource === "promo" ? "Акция / Владелец" : "Оплачена"})
                              </span>
                            ) : (
                              <span className="owner-sub-badge expired">
                                Не оплачена / истекла
                              </span>
                            )}
                          </td>
                          <td>
                            {c.periodEndsAt ? (
                              <span>
                                {new Date(c.periodEndsAt).toLocaleDateString("ru-RU")}
                                <small> (осталось {c.daysLeft} дн.)</small>
                              </span>
                            ) : (
                              <span style={{ color: "#7a9c89" }}>—</span>
                            )}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <div className="owner-sub-action-chips">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => grantSubscription(c.userId, 1)}
                                title="Подарить 1 месяц подписки"
                              >
                                +1 мес
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => grantSubscription(c.userId, 3)}
                                title="Подарить 3 месяца подписки"
                              >
                                +3 мес
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => grantSubscription(c.userId, 6)}
                                title="Подарить 6 месяцев подписки"
                              >
                                +6 мес
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => grantSubscription(c.userId, 12)}
                                title="Подарить 1 год (12 месяцев) подписки"
                              >
                                +1 год
                              </button>
                              {c.hasActiveSubscription && (
                                <button
                                  type="button"
                                  className="danger"
                                  disabled={busy}
                                  onClick={() => revokeSubscription(c.userId, c.companyName)}
                                  title="Аннулировать подписку"
                                >
                                  Снять
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} style={{ textAlign: "center", color: "#8daea0" }}>
                          Зарегистрированных перевозчиков пока нет.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {notice && <p className="owner-save-notice" role="status">{notice}</p>}
          </div>
        )}
        <div id="owner-catalog" className="owner-card"><h2>Перевозчики в каталоге</h2><p>Тестовые компании можно убрать из общего поиска. Изменение действует для всех посетителей и сохраняется в базе.</p><div className="owner-list">{entries.filter((e) => !e.hidden).length ? entries.filter((e) => !e.hidden).map((entry) => <div className="owner-entry" key={entry.id}><img src={entry.image} alt="" /><div><strong>{entry.name}</strong><small>{entry.model} {entry.demo && "· демо"}</small></div><button disabled={busy} onClick={() => void remove(entry)}><Trash2 size={15} /> Удалить</button></div>) : <div className="owner-empty"><BusFront size={24} /> В каталоге пока нет компаний.</div>}</div></div>
        <div id="owner-reviews" className="owner-card"><h2>Отзывы заказчиков · {reviews.length}</h2><p>Комментарии зарегистрированных пользователей. Реальные поездки пока не подтверждаются системой.</p><div className="owner-list">{reviews.length ? reviews.map((review) => <div className="owner-entry owner-review" key={review.id}><div><strong>{review.author} → {review.carrierName}</strong><small>Чистота {review.cleanliness} · Вождение {review.driving} · Вежливость {review.politeness} · Подача {review.punctuality}</small><p>{review.comment}</p></div><button disabled={busy} onClick={() => void removeReview(review)}><Trash2 size={15} /> Удалить</button></div>) : <div className="owner-empty">Отзывов пока нет.</div>}</div></div>
        <OwnerMailPanel />
        <OwnerModeration onChanged={() => { void load(); setToolsVersion((v) => v + 1); }} />
        <LegacyOwnerTools refreshKey={toolsVersion} />
      </>}
    </main>
  </div>;
}

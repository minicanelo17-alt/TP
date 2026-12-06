"use client";

import { Activity, BarChart3, BusFront, CreditCard, Eye, Megaphone, Radio, RefreshCw, Route, ShieldCheck, Star, TrendingUp, UsersRound } from "lucide-react";
import type { OwnerAnalytics } from "@/lib/owner-analytics-types";

const roles: Record<string, string> = { guest: "Посетитель", customer: "Заказчик", carrier: "Перевозчик", owner: "Владелец" };
const views: Record<string, string> = { search: "Поиск транспорта", orders: "Чаты и заявки", favorites: "Избранное", account: "Аккаунт", carrier: "Кабинет перевозчика", owner: "Админка", privacy: "Политика", security: "Безопасность", other: "Сайт" };
const money = (n: number) => new Intl.NumberFormat("ru-RU").format(n) + " ₽";

export default function RealAnalytics({ data, refresh }: { data: OwnerAnalytics; refresh: () => void }) {
  const maxSearches = Math.max(1, ...data.topRoutes.map((r) => r.count));
  return <section id="owner-analytics" className="owner-analytics">
    <div className="owner-analytics-heading"><div><span className="auth-overline">НАСТОЯЩИЕ ДАННЫЕ ПЛОЩАДКИ</span><h2>Аналитика и онлайн</h2><p>Показатели рассчитаны из PostgreSQL, без демонстрационных посетителей и заказов.</p></div><button type="button" onClick={refresh} aria-label="Обновить аналитику"><RefreshCw size={16} /> Обновить</button></div>
    <div className="owner-stats-grid">
      <article className="owner-stat live"><div className="owner-stat-caption"><span><i /> LIVE ОНЛАЙН</span><Radio size={19} /></div><strong>{data.onlineNow} <small>чел.</small></strong><p>На сайте за последние 2 мин · за 24 ч: {data.active24h} · за 7 дн.: {data.active7d}</p></article>
      <article className="owner-stat"><div className="owner-stat-caption"><span>ПЕРЕВОЗЧИКИ</span><BusFront size={19} /></div><strong>{data.visibleCarriers} <small>в каталоге</small></strong><p>Из них настоящих: {data.realCarriersInCatalog} · на проверке: {data.pendingProfiles} · скрыто: {data.hiddenCarriers}</p></article>
      <article className="owner-stat"><div className="owner-stat-caption"><span>ВЫРУЧКА</span><CreditCard size={19} /></div><strong>{money(data.paidRevenueRub)}</strong><p>Подтверждённые платежи · активных платных периодов: {data.paidSubscriptions}</p></article>
      <article className="owner-stat"><div className="owner-stat-caption"><span>АККАУНТЫ</span><UsersRound size={19} /></div><strong>{data.totalAccounts}</strong><p>Заказчиков: {data.registeredCustomers} · перевозчиков: {data.registeredCarriers} · новых за 7 дн.: {data.newAccounts7d}</p></article>
      <article className="owner-stat"><div className="owner-stat-caption"><span>БЕСПЛАТНЫЙ ПЕРИОД</span><ShieldCheck size={19} /></div><strong>{data.promoClaimed} <small>компаний</small></strong><p>Получили бесплатное размещение по ИНН</p></article>
      <article className="owner-stat"><div className="owner-stat-caption"><span>ОТЗЫВЫ И ОЦЕНКИ</span><Star size={19} /></div><strong>{data.totalReviews} <small>отзывов</small></strong><p>Средняя оценка: {data.averageReview === null ? "—" : data.averageReview.toFixed(1).replace(".", ",") + " / 5"}</p></article>
    </div>
    <div className="owner-insights-grid">
      <article className="owner-insight"><div className="owner-insight-title"><Activity size={22} /><div><h3>Кто сейчас на площадке</h3><p>Гости: {data.onlineGuests} · Заказчики: {data.onlineCustomers} · Перевозчики: {data.onlineCarriers} · Владелец: {data.onlineOwners}</p></div></div><div className="owner-online-list">{data.onlineFeed.length ? data.onlineFeed.map((person, i) => <div className="owner-online-row" key={i}><i /><div><b>{roles[person.role] || "Посетитель"}</b><small>{views[person.currentView] || person.currentView} · {person.device}</small></div><time>{person.secondsAgo < 10 ? "сейчас" : `${person.secondsAgo} сек назад`}</time></div>) : <p className="owner-stat-empty">За последние две минуты активных посетителей пока нет.</p>}</div></article>
      <article className="owner-insight"><div className="owner-insight-title"><Route size={22} /><div><h3>Популярные направления</h3><p>Поисков за 30 дней: {data.totalSearches30d} · сохраняются только города</p></div></div><div className="owner-routes-list">{data.topRoutes.length ? data.topRoutes.map((item) => <div className="owner-route-row" key={item.route}><div><span>{item.route}</span><b>{item.count}</b></div><div className="owner-route-track"><span style={{ width: `${Math.max(7, Math.round(item.count / maxSearches * 100))}%` }} /></div></div>) : <p className="owner-stat-empty">Пока нет поисковых запросов по маршрутам.</p>}</div></article>
    </div>
    <div className="owner-analytics-foot"><span><Eye size={16} /> Онлайн — активность браузеров за последние 2 минуты, без IP-адресов.</span><span><TrendingUp size={16} /> Ожидают подтверждения оплаты: {data.pendingPayments}</span><span><BarChart3 size={16} /> Реклама и бухгалтерия: серверный учёт ещё не подключён.</span><span><Megaphone size={16} /> Заявки и чаты витрины: демо-данные браузера, в расчёт не входят.</span></div>
    <p className="owner-generated">Обновлено: {new Date(data.generatedAt).toLocaleTimeString("ru-RU")} · Автоматическое обновление каждые 30 секунд</p>
  </section>;
}

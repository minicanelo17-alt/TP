"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays, Eye, Heart, Lightbulb, MessageCircle, MousePointerClick, Phone, Route, Search, Send, Star, TrendingDown, TrendingUp, UsersRound,
} from "lucide-react";

type Totals = { impressions: number; views: number; visitors: number; phone: number; whatsapp: number; website: number; bookingStarts: number; favorites: number; orders: number; completed: number };
type Report = {
  published: boolean; days: number; plan?: "base" | "business" | "premium"; maxDays?: number;
  carrier?: { id: number; name: string };
  current?: Totals; previous?: Totals;
  series?: { day: string; impressions: number; views: number; contacts: number; orders: number }[];
  reviews?: { total: number; inPeriod: number; average: number | null };
  busyDates?: number;
  demand?: { route: string; count: number }[];
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const fmt = (n: number) => new Intl.NumberFormat("ru-RU").format(n);

function Delta({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <small className="ca-delta">—</small>;
  if (!before) return <small className="ca-delta up"><TrendingUp size={12} /> новое</small>;
  const change = Math.round(((now - before) / before) * 100);
  if (change === 0) return <small className="ca-delta">без изменений</small>;
  return <small className={`ca-delta ${change > 0 ? "up" : "down"}`}>{change > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {change > 0 ? "+" : ""}{change}%</small>;
}

export default function CarrierAnalyticsTab({ onOpenCalendar }: { onOpenCalendar?: () => void }) {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(`/api/carrier/analytics?days=${days}`, { cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return await r.json() as Report; })
      .then((data) => { if (alive) { setReport(data); setError(""); } })
      .catch(() => { if (alive) setError("Не удалось загрузить аналитику."); });
    return () => { alive = false; };
  }, [days]);

  if (error) return <div className="carrier-panel"><p className="carrier-muted">{error}</p></div>;
  if (!report) return <div className="carrier-panel">Загружаем аналитику…</div>;
  if (!report.published || !report.current || !report.previous) {
    return (
      <div className="carrier-panel carrier-empty-box">
        <Eye size={30} />
        <h3>Аналитика появится после публикации</h3>
        <p>Как только модератор одобрит анкету и карточка компании появится в каталоге, здесь будет видно, сколько заказчиков её увидели, открыли и связались с вами.</p>
      </div>
    );
  }

  const c = report.current; const p = report.previous;
  const contacts = c.phone + c.whatsapp + c.website;
  const contactsBefore = p.phone + p.whatsapp + p.website;
  const series = report.series || [];
  const max = Math.max(1, ...series.map((s) => s.impressions));
  const tips: string[] = [];
  if (c.impressions < 10) tips.push("Карточку пока редко показывают в поиске. Добавьте все города, куда вы ездите, и все машины автопарка — так она попадёт в больше запросов.");
  if (c.impressions >= 10 && pct(c.views, c.impressions) < 8) tips.push("Карточку видят, но редко открывают. Поставьте первым яркое фото автобуса снаружи и укажите конкурентную цену «от».");
  if (c.views >= 10 && pct(contacts + c.bookingStarts, c.views) < 10) tips.push("Карточку открывают, но мало кто связывается. Заполните описание: опыт водителей, страховка, детские перевозки, условия оплаты.");
  if ((report.reviews?.total || 0) < 3) tips.push("Отзывов пока мало. Нажимайте «Рейс выполнен» после поездки — заказчик получит просьбу оценить вас, а отзыв будет с отметкой «Поездка подтверждена».");
  if (!report.busyDates) tips.push("Отмечайте в календаре дни, когда весь автопарк занят — заказчики не будут писать вам на эти даты впустую.");

  const funnel = [
    { label: "Показы в поиске", value: c.impressions, icon: <Search size={15} /> },
    { label: "Открыли карточку", value: c.views, icon: <Eye size={15} />, rate: pct(c.views, c.impressions) },
    { label: "Связались или начали заявку", value: contacts + c.bookingStarts, icon: <MousePointerClick size={15} />, rate: pct(contacts + c.bookingStarts, c.views) },
    { label: "Отправили заявку", value: c.orders, icon: <Send size={15} />, rate: pct(c.orders, c.views) },
    { label: "Поездка состоялась", value: c.completed, icon: <Star size={15} />, rate: pct(c.completed, c.orders) },
  ];

  return (
    <div className="carrier-analytics">
      <div className="ca-head">
        <div>
          <h3>Активность карточки «{report.carrier?.name}»</h3>
          <p>Уникальные посетители считаются один раз в сутки. Ваши собственные просмотры не учитываются.</p>
        </div>
        <div className="ca-period" role="group" aria-label="Период">
          {[7, 30, 90].map((d) => {
            const locked = (report.maxDays ?? 90) < d;
            return <button key={d} type="button" className={`${report.days === d ? "active" : ""}${locked ? " locked" : ""}`} disabled={locked}
              title={locked ? "Доступно на тарифах «Бизнес» и «Премиум»" : undefined}
              onClick={() => { setDays(d); setReport(null); }}>{locked ? "🔒 " : ""}{d} дней</button>;
          })}
        </div>
      </div>

      {(report.maxDays ?? 90) < 30 && (
        <div className="ca-upsell">
          <b>На тарифе «Старт» доступна статистика за 7 дней.</b>
          <span>Перейдите на «Бизнес», чтобы видеть 30 и 90 дней и получать письма о новых заявках на бирже в ваших городах.</span>
        </div>
      )}

      <div className="ca-kpis">
        <div><Search size={16} /><span>Показы в поиске</span><strong>{fmt(c.impressions)}</strong><Delta now={c.impressions} before={p.impressions} /></div>
        <div><Eye size={16} /><span>Просмотры карточки</span><strong>{fmt(c.views)}</strong><Delta now={c.views} before={p.views} /></div>
        <div><UsersRound size={16} /><span>Уникальные посетители</span><strong>{fmt(c.visitors)}</strong><Delta now={c.visitors} before={p.visitors} /></div>
        <div><Phone size={16} /><span>Звонки и мессенджеры</span><strong>{fmt(contacts)}</strong><Delta now={contacts} before={contactsBefore} /><small className="ca-sub">телефон {c.phone} · WhatsApp {c.whatsapp} · сайт {c.website}</small></div>
        <div><Send size={16} /><span>Заявки</span><strong>{fmt(c.orders)}</strong><Delta now={c.orders} before={p.orders} /><small className="ca-sub">начали оформлять {c.bookingStarts}</small></div>
        <div><Star size={16} /><span>Рейтинг</span><strong>{report.reviews?.average !== null && report.reviews?.average !== undefined ? report.reviews.average.toFixed(1).replace(".", ",") : "—"}</strong><small className="ca-sub">отзывов {report.reviews?.total ?? 0}, за период {report.reviews?.inPeriod ?? 0}</small></div>
        <div><Heart size={16} /><span>В избранном</span><strong>{fmt(c.favorites)}</strong><Delta now={c.favorites} before={p.favorites} /></div>
        <div><CalendarDays size={16} /><span>Занятые даты впереди</span><strong>{report.busyDates ?? 0}</strong>{onOpenCalendar && <button type="button" className="ca-link" onClick={onOpenCalendar}>Открыть календарь</button>}</div>
      </div>

      <div className="ca-grid">
        <div className="ca-card">
          <h4>Воронка за {report.days} дней</h4>
          <div className="ca-funnel">
            {funnel.map((f, i) => (
              <div key={f.label} className="ca-step">
                <div className="ca-step-bar" style={{ width: `${Math.max(6, (f.value / Math.max(1, funnel[0].value)) * 100)}%` }} />
                <span>{f.icon} {f.label}</span>
                <b>{fmt(f.value)}</b>
                {i > 0 && <em>{f.rate}%</em>}
              </div>
            ))}
          </div>
        </div>
        <div className="ca-card">
          <h4>По дням</h4>
          <div className="ca-chart" style={{ gridTemplateColumns: `repeat(${series.length}, 1fr)` }}>
            {series.map((s) => (
              <div key={s.day} className="ca-col" title={`${new Date(`${s.day}T12:00:00`).toLocaleDateString("ru-RU")}: показов ${s.impressions}, просмотров ${s.views}, контактов ${s.contacts}, заявок ${s.orders}`}>
                <i className="imp" style={{ height: `${(s.impressions / max) * 100}%` }} />
                <i className="view" style={{ height: `${(s.views / max) * 100}%` }} />
                {s.orders > 0 && <b className="ord" />}
              </div>
            ))}
          </div>
          <div className="ca-axis"><span>{series[0] ? new Date(`${series[0].day}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : ""}</span><span>сегодня</span></div>
          <div className="ca-legend"><span><i className="imp" /> показы</span><span><i className="view" /> просмотры</span><span><i className="ord" /> день с заявкой</span></div>
        </div>
      </div>

      <div className="ca-grid">
        <div className="ca-card">
          <h4><Route size={14} /> Что ищут в ваших городах</h4>
          {report.demand?.length ? (
            <ol className="ca-demand">{report.demand.map((d) => <li key={d.route}><span>{d.route}</span><b>{d.count}</b></li>)}</ol>
          ) : <p className="carrier-muted">За период поисков по вашим городам пока не было.</p>}
        </div>
        <div className="ca-card">
          <h4><Lightbulb size={14} /> Как получить больше заявок</h4>
          {tips.length ? <ul className="ca-tips">{tips.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="carrier-muted"><MessageCircle size={13} /> Карточка работает хорошо — продолжайте быстро отвечать на заявки.</p>}
        </div>
      </div>
    </div>
  );
}

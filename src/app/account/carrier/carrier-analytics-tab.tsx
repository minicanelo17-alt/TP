"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock3,
  Eye,
  Heart,
  MessageSquareText,
  MousePointerClick,
  Phone,
  RefreshCw,
  Sparkles,
  TrendingUp,
  UsersRound,
} from "lucide-react";

type DailyStat = {
  date: string;
  label: string;
  impressions: number;
  views: number;
  contacts: number;
  orders: number;
};

type FeedItem = {
  id: string;
  type: string;
  title: string;
  device: string;
  createdAt: string;
};

type AnalyticsData = {
  carrierId: number | null;
  carrierName: string;
  publishedInCatalog: boolean;
  profileStatus: string;
  metrics: {
    impressions: number;
    cardViews: number;
    phoneClicks: number;
    chatStarts: number;
    favoriteAdds: number;
    totalOrders: number;
    completedOrders: number;
    paidOrders: number;
    conversionPercent: number;
  };
  dailyStats: DailyStat[];
  recentFeed: FeedItem[];
};

export function CarrierAnalyticsTab({
  onNotify,
}: {
  onNotify: (message: string, isError?: boolean) => void;
}) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    setLoadError("");
    try {
      const response = await fetch("/api/carrier/analytics", { cache: "no-store" });
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Ошибка сервера (${response.status})`);
      }
      const result = await response.json();
      setData(result);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "Ошибка загрузки аналитики.";
      setLoadError(msg);
      onNotify(msg, true);
    } finally {
      setLoading(false);
      setBusy(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <div className="carrier-panel carrier-loading-box">Загружаем аналитику вашей карточки…</div>;
  }

  if (!data) {
    return (
      <div className="carrier-panel carrier-empty-box">
        <p>
          {loadError || "Не удалось получить данные аналитики."} Нажмите «Повторить» или обновите страницу.
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={load}
          disabled={busy}
        >
          {busy ? "Загружаем…" : "Повторить"}
        </button>
      </div>
    );
  }

  const maxDailyViews = Math.max(1, ...data.dailyStats.map((d) => d.views + d.impressions));

  return (
    <div className="carrier-analytics-stack">
      {/* Шапка аналитики */}
      <div className="carrier-analytics-header">
        <div>
          <h2>
            <TrendingUp size={20} />
            Аналитика карточки и внимание заказчиков
          </h2>
          <p>
            Реальная статистика интереса к вашему автопарку на платформе TransPort: показы в каталоге,
            открытия карточки, звонки и переходы к заявкам.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={load}
          disabled={busy}
          title="Обновить аналитику"
        >
          <RefreshCw size={14} className={busy ? "spin-icon" : ""} />
          Обновить
        </button>
      </div>

      {/* Статус в каталоге */}
      <div className={`carrier-catalog-status-banner ${data.publishedInCatalog ? "is-live" : "is-pending"}`}>
        <div className="status-badge-icon">
          {data.publishedInCatalog ? <CheckCircle2 size={18} /> : <Clock3 size={18} />}
        </div>
        <div className="status-badge-text">
          <strong>
            {data.publishedInCatalog
              ? "✓ Ваша карточка опубликована в публичном каталоге TransPort"
              : "Карточка ожидает завершения модерации администратором"}
          </strong>
          <span>
            {data.publishedInCatalog
              ? "Заказчики видят ваш транспорт в результатах поиска по указанным городам и могут связываться с диспетчерской напрямую."
              : "После одобрения анкеты владельцем площадки ваша компания появится в поиске для всех посетителей."}
          </span>
        </div>
      </div>

      {/* KPI карточки */}
      <div className="carrier-kpi-grid">
        <div className="carrier-kpi-card">
          <div className="kpi-card-top">
            <span>ПОКАЗЫ В ПОИСКЕ</span>
            <Eye size={17} />
          </div>
          <strong>{data.metrics.impressions}</strong>
          <small>Карточка выводилась в результатах подбора транспорта</small>
        </div>

        <div className="carrier-kpi-card kpi-views">
          <div className="kpi-card-top">
            <span>ОТКРЫТИЯ КАРТОЧКИ</span>
            <MousePointerClick size={17} />
          </div>
          <strong>{data.metrics.cardViews}</strong>
          <small>Заказчики кликнули и изучили ваш автопарк подробно</small>
        </div>

        <div className="carrier-kpi-card kpi-contacts">
          <div className="kpi-card-top">
            <span>КЛИКИ ПО ТЕЛЕФОНУ</span>
            <Phone size={17} />
          </div>
          <strong>{data.metrics.phoneClicks}</strong>
          <small>Звонки в диспетчерскую и переходы в WhatsApp</small>
        </div>

        <div className="carrier-kpi-card kpi-chats">
          <div className="kpi-card-top">
            <span>ЗАЯВКИ В ЧАТЕ</span>
            <MessageSquareText size={17} />
          </div>
          <strong>{data.metrics.totalOrders}</strong>
          <small>Сделок оформлено: {data.metrics.completedOrders} завершено, {data.metrics.paidOrders} оплачено</small>
        </div>

        <div className="carrier-kpi-card kpi-favorites">
          <div className="kpi-card-top">
            <span>В ИЗБРАННОМ</span>
            <Heart size={17} />
          </div>
          <strong>{data.metrics.favoriteAdds}</strong>
          <small>Заказчики сохранили вашу компанию с сердечком</small>
        </div>

        <div className="carrier-kpi-card kpi-conversion">
          <div className="kpi-card-top">
            <span>КОНВЕРСИЯ В ЗАКАЗ</span>
            <Sparkles size={17} />
          </div>
          <strong>{data.metrics.conversionPercent}%</strong>
          <small>Доля заказчиков, перешедших от просмотра к заявке</small>
        </div>
      </div>

      {/* График активности по дням (последние 14 дней) */}
      <div className="carrier-chart-card">
        <div className="chart-card-header">
          <div>
            <h3>
              <BarChart3 size={17} />
              Динамика интереса за последние 14 дней
            </h3>
            <p>Просмотры карточки и показы в поиске по дням</p>
          </div>
        </div>

        <div className="carrier-bar-chart">
          {data.dailyStats.map((d) => {
            const heightPercent = Math.max(8, Math.round((d.views / maxDailyViews) * 100));
            return (
              <div className="chart-day-col" key={d.date} title={`${d.label}: ${d.views} просмотров, ${d.impressions} показов, ${d.orders} заявок`}>
                <div className="chart-bar-wrap">
                  <div className="chart-bar-fill" style={{ height: `${heightPercent}%` }}>
                    {d.views > 0 && <span>{d.views}</span>}
                  </div>
                </div>
                <span className="chart-day-label">{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Лента недавних действий заказчиков */}
      <div className="carrier-activity-feed-card">
        <h3>
          <Activity size={17} />
          Недавняя активность заказчиков
        </h3>
        <p className="carrier-muted">
          События интереса посетителей к вашему автопарку в режиме реального времени
        </p>

        {data.recentFeed.length ? (
          <div className="carrier-feed-list">
            {data.recentFeed.map((item) => (
              <div className="carrier-feed-row" key={item.id}>
                <div className="feed-row-dot" />
                <div className="feed-row-main">
                  <strong>{item.title}</strong>
                  <small>{item.device}</small>
                </div>
                <time className="feed-row-time">
                  {new Date(item.createdAt).toLocaleString("ru-RU", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </div>
            ))}
          </div>
        ) : (
          <div className="carrier-empty-feed">
            Пока нет недавних событий. Как только посетители начнут искать транспорт по вашим городам, здесь появится лента активности.
          </div>
        )}
      </div>

      {/* Советы по увеличению просмотров */}
      <div className="carrier-analytics-tips">
        <h4>
          <Sparkles size={16} />
          Как получать больше просмотров и заказов:
        </h4>
        <ul>
          <li>
            <b>Добавьте все машины автопарка:</b> заказчики фильтруют по вместимости (19, 35, 49+ мест). Чем полнее автопарк, тем чаще компания попадает в поиск.
          </li>
          <li>
            <b>Загрузите качественные фото:</b> карточки с 3+ фотографиями салона получают в 2,5 раза больше открытий.
          </li>
          <li>
            <b>Отметьте допуск к детским перевозкам (ПП № 1527):</b> школы и организаторы мероприятий выбирают только перевозчиков с бейджем «Дети · ГАИ».
          </li>
          <li>
            <b>Ведите календарь занятости:</b> отмечайте дни, когда транспорт занят, чтобы заказчики получали только актуальные предложения.
          </li>
        </ul>
      </div>
    </div>
  );
}

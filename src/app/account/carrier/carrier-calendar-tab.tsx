"use client";

import { useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock,
  EyeOff,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CarrierCalendarTab({
  initialDates,
  onSaved,
  onNotify,
}: {
  initialDates: string[];
  onSaved: () => Promise<void>;
  onNotify: (message: string, isError?: boolean) => void;
}) {
  const [dates, setDates] = useState<string[]>(initialDates || []);
  const [month, setMonth] = useState(() => new Date());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasChanges, setHasChanges] = useState(false);

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = dateKey(new Date());

  const toggleDate = (key: string) => {
    setDates((prev) => {
      const next = prev.includes(key) ? prev.filter((d) => d !== key) : [...prev, key].sort();
      setHasChanges(true);
      return next;
    });
  };

  const removeDate = (key: string) => {
    setDates((prev) => {
      const next = prev.filter((d) => d !== key);
      setHasChanges(true);
      return next;
    });
  };

  const blockToday = () => {
    if (!dates.includes(today)) {
      setDates((prev) => [...prev, today].sort());
      setHasChanges(true);
    }
  };

  const blockTomorrow = () => {
    const tmrw = new Date();
    tmrw.setDate(tmrw.getDate() + 1);
    const tmrwKey = dateKey(tmrw);
    if (!dates.includes(tmrwKey)) {
      setDates((prev) => [...prev, tmrwKey].sort());
      setHasChanges(true);
    }
  };

  const blockMonthWeekends = () => {
    const toAdd: string[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(month.getFullYear(), month.getMonth(), day);
      const key = dateKey(d);
      if (key >= today && (d.getDay() === 0 || d.getDay() === 6)) {
        if (!dates.includes(key)) toAdd.push(key);
      }
    }
    if (toAdd.length) {
      setDates((prev) => [...new Set([...prev, ...toAdd])].sort());
      setHasChanges(true);
      onNotify(`Добавлены все выходные дни за ${month.toLocaleDateString("ru-RU", { month: "long" })}`);
    }
  };

  const clearAll = () => {
    if (!dates.length) return;
    if (window.confirm("Очистить все занятые даты? Ваш транспорт снова станет доступен на все дни.")) {
      setDates([]);
      setHasChanges(true);
    }
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/carrier/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unavailableDates", dates }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Не удалось сохранить календарь занятости.");
      setHasChanges(false);
      await onSaved();
      onNotify(`Календарь занятости успешно сохранён (занятых дат: ${dates.length})`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка сохранения календаря.");
    } finally {
      setBusy(false);
    }
  };

  const futureBlockedDates = dates.filter((d) => d >= today);

  return (
    <div className="carrier-calendar-panel">
      <div className="carrier-calendar-header">
        <div>
          <h2>
            <CalendarDays size={20} />
            Календарь занятости автопарка
          </h2>
          <p>
            Отмечайте даты, когда автобусы находятся на выезде, техобслуживании или забронированы.
            В эти дни ваша компания <b>автоматически скрывается из поиска</b> заказчиков по дате.
          </p>
        </div>
        <div className="carrier-calendar-head-actions">
          {hasChanges && (
            <span className="carrier-calendar-unsaved-badge">
              Есть несохранённые изменения
            </span>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={save}
          >
            <Check size={15} />
            {busy ? "Сохраняем…" : "Сохранить календарь"}
          </button>
        </div>
      </div>

      {/* Поясняющий баннер */}
      <div className="carrier-calendar-guide-banner">
        <div className="guide-banner-icon">
          <EyeOff size={18} />
        </div>
        <div className="guide-banner-text">
          <strong>Как это работает для заказчиков:</strong>
          <span>
            Когда заказчик указывает дату поездки в поисковой строке, система сверяет её с вашим календарём.
            Если вы отметили этот день красным, карточка вашей компании исключается из выдачи — вы не тратите время
            на отказы, а заказчики получают только актуальные варианты.
          </span>
        </div>
      </div>

      {error && <div className="owner-error" role="alert"><CircleAlert size={16} /> {error}</div>}

      <div className="carrier-calendar-body-grid">
        {/* Интерактивная сетка месяца */}
        <div className="carrier-calendar-grid-card">
          <div className="calendar-month-nav">
            <button
              type="button"
              className="calendar-nav-btn"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              aria-label="Предыдущий месяц"
            >
              <ChevronLeft size={18} />
            </button>
            <strong className="calendar-month-title">
              {month
                .toLocaleDateString("ru-RU", { month: "long", year: "numeric" })
                .replace(" г.", "")}
            </strong>
            <button
              type="button"
              className="calendar-nav-btn"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              aria-label="Следующий месяц"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="calendar-weekdays-row">
            {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d, i) => (
              <span key={d} className={i >= 5 ? "is-weekend" : ""}>
                {d}
              </span>
            ))}
          </div>

          <div className="calendar-month-days-grid">
            {Array.from({ length: offset }, (_, i) => (
              <span key={`empty-${i}`} className="calendar-day-empty" />
            ))}

            {Array.from({ length: daysInMonth }, (_, i) => {
              const dayNum = i + 1;
              const d = new Date(month.getFullYear(), month.getMonth(), dayNum);
              const key = dateKey(d);
              const isPast = key < today;
              const isToday = key === today;
              const isBlocked = dates.includes(key);
              const isWeekend = d.getDay() === 0 || d.getDay() === 6;

              return (
                <button
                  type="button"
                  key={key}
                  disabled={isPast}
                  className={`calendar-day-cell ${isPast ? "is-past" : ""} ${
                    isBlocked ? "is-blocked" : "is-available"
                  } ${isToday ? "is-today" : ""} ${isWeekend ? "is-weekend" : ""}`}
                  onClick={() => toggleDate(key)}
                  title={
                    isPast
                      ? "Прошедшая дата"
                      : isBlocked
                        ? `${key}: ЗАНЯТО (нажмите, чтобы освободить)`
                        : `${key}: СВОБОДНО (нажмите, чтобы занять)`
                  }
                >
                  <span className="calendar-day-number">{dayNum}</span>
                  {isBlocked && (
                    <span className="calendar-day-status-pill">
                      <Lock size={10} /> Занято
                    </span>
                  )}
                  {isToday && <span className="calendar-day-today-tag">сегодня</span>}
                </button>
              );
            })}
          </div>

          {/* Быстрые пресеты */}
          <div className="calendar-fast-presets-bar">
            <span className="presets-label">Быстрые действия:</span>
            <div className="presets-buttons">
              <button type="button" onClick={blockToday}>
                Занять сегодня
              </button>
              <button type="button" onClick={blockTomorrow}>
                Занять завтра
              </button>
              <button type="button" onClick={blockMonthWeekends}>
                Занять выходные месяца
              </button>
              {dates.length > 0 && (
                <button type="button" className="danger" onClick={clearAll}>
                  <RotateCcw size={12} /> Очистить все
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Список занятых дат справа */}
        <div className="carrier-calendar-sidebar-card">
          <div className="sidebar-card-header">
            <h3>Занятые даты ({futureBlockedDates.length})</h3>
            <span className="sidebar-subtitle">
              Дни, когда транспорт не показывается в поиске
            </span>
          </div>

          {futureBlockedDates.length ? (
            <div className="blocked-dates-chips-list">
              {futureBlockedDates.map((key) => {
                const [y, m, day] = key.split("-");
                const d = new Date(Number(y), Number(m) - 1, Number(day));
                const formatted = d.toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "short",
                  weekday: "short",
                });
                return (
                  <div className="blocked-date-chip" key={key}>
                    <span>
                      <b>{key}</b> ({formatted})
                    </span>
                    <button
                      type="button"
                      onClick={() => removeDate(key)}
                      title="Снять блокировку с этой даты"
                      aria-label={`Разблокировать ${key}`}
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="carrier-empty-blocked">
              <Sparkles size={20} />
              <p>
                Пока нет заблокированных дат. Ваш автопарк показывается заказчикам во все дни.
              </p>
            </div>
          )}

          <div className="sidebar-save-action">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={save}
              style={{ width: "100%" }}
            >
              <Check size={15} />
              {busy ? "Сохраняем…" : "Применить и сохранить"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

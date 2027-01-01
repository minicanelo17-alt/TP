"use client";
import { useState, useEffect, type FormEvent } from "react";
import {
  Radar,
  ArrowRight,
  RefreshCw,
  ChevronDown,
  Clock,
  BusFront,
} from "lucide-react";
import { normalizeCityKey, parseAddressEndpoint } from "@/lib/types";
import ConsentChecks from "./ConsentChecks";
import "./returns.css";
import "./radar.css";
type Slot = {
  day: string;
  origin: string;
  destination: string;
  best: number;
  count: number;
  start: number;
  end: number;
  hours: number[];
  capacity: number;
  children: boolean;
};
type Ride = {
  id: number;
  price: number;
  previous_price?: number;
  departure: string;
  company_name: string;
  model: string;
  seats: number;
  notes: string;
};
type Watch = {
  id: number;
  origin: string;
  destination: string;
  earliest: string;
  latest: string;
  budget: number | null;
  children: boolean;
  passengers: number;
  drop_alert: boolean;
  alert: boolean;
  notified_at: string | null;
  rides: Ride[];
};
type Data = { routes?: Slot[]; watches?: Watch[]; mail?: boolean };
const min = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
const rub = (n: number) => n.toLocaleString("ru-RU") + " ₽";
const clock = (s: string) =>
  new Date(s).toLocaleTimeString("ru-RU", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
  });
const date = (s: string) =>
  new Date(s).toLocaleDateString("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
type Props = {
  mode: "customer" | "carrier" | "owner";
  from?: string;
  to?: string;
  day?: string;
  count?: number;
  kids?: boolean;
  vehicle?: string;
  choose?: (
    origin: string,
    destination: string,
    departure: string,
    capacity: number,
  ) => void;
  booked?: (id: number) => void;
};
export default function RouteRadar({
  mode,
  from = "",
  to = "",
  day = "",
  count = 1,
  kids,
  vehicle,
  choose,
  booked,
}: Props) {
  const customer = mode === "customer";
  const [open, toggle] = useState(false),
    [form, show] = useState(false),
    [data, set] = useState<Data>(),
    [v, refresh] = useState(0),
    [busy, lock] = useState(false),
    [msg, say] = useState(""),
    [err, error] = useState(""),
    [page, size] = useState(4),
    [city, filter] = useState(""),
    [selected, select] = useState("");
  const url =
    "/api/radar" +
    (mode === "owner"
      ? "?owner=1"
      : vehicle
        ? "?vehicle=" + encodeURIComponent(vehicle)
        : "");
  useEffect(() => {
    let ctrl: AbortController | undefined;
    const load = () => {
      ctrl?.abort();
      ctrl = new AbortController();
      const signal = ctrl.signal;
      fetch(url, { cache: "no-store", signal })
        .then(async (r) => {
          const d = await r.json();
          if (signal.aborted) return;
          if (!r.ok) {
            set(undefined);
            error(d.error);
            return;
          }
          error("");
          set(d);
        })
        .catch(() => {
          if (!signal.aborted) error("Проверьте соединение и обновите список.");
        });
    };
    load();
    const timer = setInterval(() => {
      if (!document.hidden && !busy) load();
    }, 45000);
    return () => {
      ctrl?.abort();
      clearInterval(timer);
    };
  }, [url, v, busy]);
  const watches = data?.watches || [],
    hits = watches.reduce((n, w) => n + w.rides.length, 0);
  const routes = (data?.routes || []).filter(
    (r) =>
      (!city ||
        [r.origin, r.destination].some((x) =>
          normalizeCityKey(x).includes(normalizeCityKey(city)),
        )) &&
      (!from || normalizeCityKey(from) === normalizeCityKey(r.origin)) &&
      (!to || normalizeCityKey(to) === normalizeCityKey(r.destination)),
  );
  async function send(payload: object, action: string) {
    lock(true);
    say("");
    try {
      const r = await fetch(
        action === "request" ? "/api/returns" : "/api/radar",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, action }),
        },
      );
      const result = await r.json();
      if (!r.ok) {
        say(result.error || "Не удалось сохранить");
        return;
      }
      show(false);
      select("");
      say(
        action === "watch"
          ? "Поиск включён. Предложения будут появляться здесь."
          : action === "remove"
            ? "Поиск отключён"
            : "Заявка создана. Перейдите в чат заказа.",
      );
      if (result.order) booked?.(result.order);
    } catch {
      say("Обновите список перед повтором.");
    } finally {
      lock(false);
    }
  }
  function watch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void send(
      {
        ...Object.fromEntries(f),
        children: f.has("children"),
        alert: !!f.get("alert"),
        drop: f.get("alert") === "drop",
      },
      "watch",
    );
  }
  return (
    <section className="rt-board rr">
      <button
        type="button"
        className="rr-toggle"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <span className="rr-icon">
          <Radar size={24} />
        </span>
        <span>
          <b>Радар рейсов</b>
          <small>
            {customer
              ? "Укажите время и бюджет, чтобы увидеть подходящие обратные рейсы."
              : "Когда лучше выехать · спрос по часам"}
          </small>
        </span>
        <strong>
          {data
            ? customer
              ? "Совпадений · " + hits
              : "Маршрутов · " + routes.length
            : "Открыть"}
        </strong>
        <ChevronDown size={17} />
      </button>
      {open && (
        <>
          <div className="rt-row">
            <div>
              <p>
                {customer
                  ? "Маршрут отслеживается до конца выбранного интервала. Заявку отправляете вы."
                  : "График показывает максимум одновременных поисков за каждый час по Москве. Каждый заказчик ищет отдельный автобус. Цена и готовность забронировать не учитываются."}
              </p>
            </div>
            <button
              type="button"
              aria-label="Обновить радар"
              onClick={() => refresh((n) => n + 1)}
            >
              <RefreshCw size={16} />
            </button>
            {customer && (
              <button
                className="rt-go"
                type="button"
                onClick={() => show(!form)}
              >
                {form ? "Свернуть" : "Следить за маршрутом"}
              </button>
            )}
          </div>
          {(msg || err) && <strong role="status">{err || msg}</strong>}
          {customer && form && (
            <form onSubmit={watch}>
              <div className="rt-fields">
                <label>
                  Из города
                  <input
                    required
                    name="origin"
                    maxLength={75}
                    defaultValue={parseAddressEndpoint(from).city}
                    placeholder="Санкт-Петербург"
                  />
                </label>
                <label>
                  В город
                  <input
                    required
                    name="destination"
                    maxLength={75}
                    defaultValue={parseAddressEndpoint(to).city}
                    placeholder="Москва"
                  />
                </label>
                <label>
                  Дата
                  <input required type="date" name="date" defaultValue={day} />
                </label>
              </div>
              <div className="rt-fields">
                <label>
                  Выезд с · МСК
                  <input
                    name="start"
                    type="time"
                    required
                    defaultValue="08:00"
                  />
                </label>
                <label>
                  До · МСК
                  <input name="end" type="time" required defaultValue="20:00" />
                </label>
                <label>
                  Пассажиров
                  <input
                    name="passengers"
                    type="number"
                    min={1}
                    max={200}
                    required
                    defaultValue={count || 1}
                  />
                </label>
                <label>
                  Весь автобус до, ₽
                  <input
                    name="budget"
                    type="number"
                    min={100}
                    max={50000000}
                    placeholder="Любая цена"
                  />
                </label>
              </div>
              <label>
                <input type="checkbox" name="children" defaultChecked={kids} />{" "}
                Детская перевозка
              </label>
              {data?.mail && (
                <label>
                  Одно письмо о подходящем рейсе
                  <select name="alert">
                    <option value="">Без писем</option>
                    <option value="new">При новой публикации</option>
                    <option value="drop">При снижении цены</option>
                  </select>
                </label>
              )}
              <label>
                <input required type="checkbox" name="publicationConsent" />{" "}
                Разрешаю показывать перевозчикам обезличенный спрос по городам,
                времени и размеру группы. Бюджет и контакты скрыты.
              </label>
              <button className="rt-go" disabled={busy}>
                Включить подбор
              </button>
            </form>
          )}
          {watches.map((w) => (
            <article key={w.id}>
              <div className="rt-row">
                <div>
                  <h3>
                    {w.origin} <ArrowRight size={16} />
                    {w.destination}
                  </h3>
                  <small>
                    {date(w.earliest)} · {clock(w.earliest)}–{clock(w.latest)}{" "}
                    МСК · {w.passengers} пасс.{" "}
                    {w.children ? " · Детская перевозка" : ""}{" "}
                    {w.budget ? " · до " + rub(w.budget) : ""}
                  </small>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Остановить подбор по этому маршруту?"))
                      void send({ id: w.id }, "remove");
                  }}
                >
                  Остановить
                </button>
              </div>
              {w.alert && (
                <small>
                  {w.notified_at
                    ? "Уведомление запрошено"
                    : w.drop_alert
                      ? "Ждём снижения цены"
                      : "Ждём новую публикацию для уведомления"}
                </small>
              )}
              {!w.rides.length && (
                <p>Поиск активен. Подходящих рейсов пока нет.</p>
              )}
              {w.rides.map((r) => {
                const k = w.id + "-" + r.id;
                return (
                  <div className="rr-match" key={k}>
                    <div className="rt-row">
                      <div>
                        <b>
                          {clock(r.departure)} · {rub(r.price)}{" "}
                          {r.previous_price && (
                            <del>{rub(r.previous_price)}</del>
                          )}
                        </b>
                        <p>
                          {r.company_name} · {r.model} · {r.seats} мест
                        </p>
                        <small>{r.notes}</small>
                      </div>
                      <span>
                        {w.budget && r.price < w.budget
                          ? "Ниже лимита на " + rub(w.budget - r.price)
                          : "В пределах условий"}
                      </span>
                      <button
                        type="button"
                        className="rt-go"
                        onClick={() => select(selected === k ? "" : k)}
                      >
                        {selected === k ? "Свернуть" : "Запросить рейс"}
                      </button>
                    </div>
                    {selected === k && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void send(
                            {
                              ...Object.fromEntries(
                                new FormData(e.currentTarget),
                              ),
                              id: r.id,
                              price: r.price,
                              watch: w.id,
                              children: w.children,
                              passengers: w.passengers,
                            },
                            "request",
                          );
                        }}
                      >
                        <div className="rt-fields">
                          <label>
                            Имя
                            <input required name="name" maxLength={120} />
                          </label>
                          <label>
                            Телефон
                            <input
                              required
                              type="tel"
                              name="phone"
                              maxLength={40}
                            />
                          </label>
                          <label>
                            Пожелания
                            <input name="notes" maxLength={500} />
                          </label>
                        </div>
                        <ConsentChecks publication="Разрешаю передать контакты перевозчику." />
                        <small>
                          После отправки подбор по этому маршруту остановится.
                          Дождитесь подтверждения в чате.
                        </small>
                        <button className="rt-go" disabled={busy}>
                          Отправить заявку
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </article>
          ))}
          {!customer && (
            <>
              <div className="rt-fields">
                <label>
                  Фильтр по городу
                  <input
                    value={city}
                    placeholder="Например, СПб"
                    onChange={(e) => filter(e.target.value)}
                  />
                </label>
                <div>
                  {mode === "carrier" && (
                    <small>
                      {vehicle
                        ? "Учтена вместимость выбранного ТС"
                        : "Расчёт по самой вместительной машине парка"}
                    </small>
                  )}
                </div>
              </div>
              {data && !routes.length && (
                <p>Нет активных поисков по этим условиям.</p>
              )}
              <div className="rr-grid">
                {routes.slice(0, page).map((r) => (
                  <article key={r.origin + r.destination + r.day}>
                    <small>
                      {date(r.day)} · поисков за день {r.count}
                    </small>
                    <h3>
                      {r.origin} <ArrowRight size={16} /> {r.destination}
                    </h3>
                    <div
                      className="rr-chart"
                      role="img"
                      aria-label={
                        "Пик в " + min(r.start) + ", поисков " + r.best
                      }
                    >
                      {r.hours.map((n, i) => (
                        <i
                          key={i}
                          title={i + " ч · " + n}
                          style={{
                            height: Math.max(5, (n / r.best) * 100) + "%",
                            background:
                              n === r.best
                                ? "#c2ff83"
                                : n
                                  ? "#59c9a0"
                                  : "#325443",
                          }}
                        />
                      ))}
                    </div>
                    <div className="rr-axis">
                      {["00", "06", "12", "18", "24"].map((t) => (
                        <span key={t}>{t}</span>
                      ))}
                    </div>
                    <b>
                      <Clock size={16} /> {min(r.start)}
                      {r.end !== r.start ? " – " + min(r.end) : ""} МСК
                    </b>
                    <small>
                      <BusFront size={15} /> Подходит по времени для {r.best} из{" "}
                      {r.count} · до {r.capacity} мест{" "}
                      {r.children ? " · Есть детская группа" : ""}
                    </small>
                    {choose && (
                      <button
                        type="button"
                        className="rt-go"
                        onClick={() =>
                          choose(
                            r.origin,
                            r.destination,
                            r.day + "T" + min(r.start),
                            r.capacity,
                          )
                        }
                      >
                        Предложить выезд в {min(r.start)}
                      </button>
                    )}
                  </article>
                ))}
              </div>
              {routes.length > page && (
                <button type="button" onClick={() => size(page + 4)}>
                  Показать ещё
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

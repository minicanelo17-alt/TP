"use client";
import { useEffect, useState, type FormEvent } from "react";
import {
  Radio,
  MapPin,
  Route,
  Calculator,
  Clock,
  Users,
  RefreshCw,
  Siren,
} from "lucide-react";
import "./returns.css";
import "./dispatch.css";
type Score = { samples?: number; percent?: number; company_name?: string };
type Bus = Score & { model: string; seats: number; phone: string; km: number };
type Offer = Bus & { id: number; price: number };
type Vehicle = {
  id: string;
  model: string;
  seats: number;
  watching: boolean;
  nearby_until: string;
  last_fix: string;
};
type Job = Score & {
  id: number;
  origin: string;
  destination: string;
  status: string;
  trip_date: string;
  trip_time: string;
  amount: number;
  reported: boolean;
  planned: string;
  arrived: string;
  carrier_name: string;
};
type Call = Job & {
  job: number;
  urgent: boolean;
  selected: number;
  manual: boolean;
  incoming: boolean;
  until_at: string;
  children: boolean;
  passengers: number;
  responses: number;
  offers: Offer[];
};
type Chain = {
  job: number;
  next: number;
  from: string;
  via: string;
  to: string;
  model: string;
  at: number;
  gap: number;
  back: boolean;
  passengers: number;
};
type Data = {
  calls: Call[];
  stats?: Score[];
  jobs?: Job[];
  chains?: Chain[];
  vehicles?: Vehicle[];
  listed?: boolean;
};
const money = (v: number) => Math.round(v).toLocaleString("ru-RU") + " ₽";
const fmt = (v: string | number) =>
  new Date(v).toLocaleString("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }) + " МСК";
function Rating({ s }: { s?: Score }) {
  return (
    <small>
      {s?.samples
        ? "Вовремя · " + s.percent + "% из " + s.samples + " подач"
        : "Пока нет измеренных подач"}
    </small>
  );
}
function Costs({ jobs }: { jobs: Job[] }) {
  const [values, set] = useState(["", "", "", "25", "70", "", "", "", ""]);
  const [income, km, dead, consumption, liter, wages, tolls, other, tax] =
    values.map(Number);
  const fuel = ((km + dead) * consumption * liter) / 100,
    expenses = fuel + wages + tolls + other + (income * tax) / 100,
    net = income - expenses;
  const update = (i: number, v: string) =>
    set((old) => old.map((x, k) => (k === i ? v : x)));
  return (
    <>
      <div className="rt-row">
        <h3>Экономика рейса</h3>
        <select
          aria-label="Цена из заявки"
          defaultValue=""
          onChange={(e) =>
            update(
              0,
              String(
                jobs.find((j) => j.id === Number(e.target.value))?.amount || "",
              ),
            )
          }
        >
          <option value="">Ввести цену вручную</option>
          {jobs
            .filter((j) => j.amount)
            .map((j) => (
              <option key={j.id} value={j.id}>
                №{j.id} · {money(j.amount)}
              </option>
            ))}
        </select>
      </div>
      <div className="dx-metrics">
        {[
          ["Результат", money(net)],
          ["Затраты", money(expenses)],
          ["Маржа", income ? ((100 * net) / income).toFixed(1) + "%" : "—"],
          ["На топливо", money(fuel)],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <div className="dx-numbers">
        {[
          "Выручка, ₽",
          "С пассажирами, км",
          "Пустой пробег, км",
          "Расход, л/100 км",
          "Топливо, ₽/л",
          "Водитель, ₽",
          "Платные дороги, ₽",
          "Прочие расходы, ₽",
          "Налог с выручки, %",
        ].map((n, i) => (
          <label key={n}>
            {n}
            <input
              type="number"
              step="any"
              min="0"
              value={values[i]}
              placeholder="0"
              onChange={(e) =>
                update(
                  i,
                  Number(e.target.value) >= 0 &&
                    Number(e.target.value) <= (i === 8 ? 100 : 1e9)
                    ? e.target.value
                    : "",
                )
              }
            />
          </label>
        ))}
      </div>
      <p>
        Расход и цена топлива для примера. Введите свои данные. Пустые поля
        считаются нулём. Расчёт остаётся в этой вкладке.
      </p>
    </>
  );
}
function Point({ label }: { label: string }) {
  const [coords, set] = useState(["", ""]),
    [error, say] = useState("");
  return (
    <>
      <div className="rt-fields">
        {["Широта", "Долгота"].map((l, i) => (
          <label key={l}>
            {l}
            <input
              type="number"
              step="any"
              name={i ? "lon" : "lat"}
              min={i ? -180 : -85}
              max={i ? 180 : 85}
              required
              value={coords[i]}
              onChange={(e) =>
                set(coords.map((v, k) => (k === i ? e.target.value : v)))
              }
              placeholder={i ? "37.617" : "55.755"}
            />
          </label>
        ))}
        <button
          type="button"
          onClick={() => {
            say("Определяем место…");
            if (!navigator.geolocation)
              return say("Введите координаты вручную");
            navigator.geolocation.getCurrentPosition(
              (p) => {
                set([
                  p.coords.latitude.toFixed(5),
                  p.coords.longitude.toFixed(5),
                ]);
                say("");
              },
              () => say("Введите координаты вручную"),
              { timeout: 10000 },
            );
          }}
        >
          <MapPin size={16} /> Я на месте
        </button>
      </div>
      <small>{error || label}</small>
    </>
  );
}
const options = [
  ["Партнёры", Users],
  ["Автобусы рядом", MapPin],
  ["Цепочки", Route],
  ["Рентабельность", Calculator],
  ["Пунктуальность", Clock],
] as const;
export default function Dispatch({
  role,
  booked,
  board,expanded=false,
}: { expanded?:boolean;
  role: "owner" | "carrier" | "customer";
  booked?: (id: number) => void;
  board?: (id: number) => void;
}) {
  const car = role === "carrier",
    admin = role === "owner";
  const [tab, go] = useState(0),
    [data, set] = useState<Data>(),
    [found, show] = useState<Bus[]>(),
    [msg, say] = useState(""),
    [refresh, tick] = useState(0),
    [busy, lock] = useState(false),
    [urgent, sos] = useState(false);
  const [open, expand] = useState(car||expanded);
  useEffect(() => {
    let ctrl: AbortController | undefined;
    const load = async () => {
      ctrl?.abort();
      ctrl = new AbortController();
      const signal = ctrl.signal;
      try {
        const r = await fetch("/api/dispatch" + (admin ? "?owner=1" : ""), {
          signal,
          cache: "no-store",
        });
        const d = await r.json();
        if (!signal.aborted) {
          if (r.ok) set(d);
          else say(d.error || "Ошибка загрузки");
        }
      } catch {
        if (!signal.aborted) say("Обновите данные диспетчерской.");
      }
    };
    void load();
    const timer = setInterval(() => {
      if (!document.hidden && !busy) void load();
    }, 30000);
    return () => {
      ctrl?.abort();
      clearInterval(timer);
    };
  }, [admin, refresh, busy]);
  const calls = data?.calls || [],
    jobs = data?.jobs || [],
    vehicles = data?.vehicles || [],
    chains = data?.chains || [];
  async function send(action: string, payload: object, done: string) {
    lock(true);
    say("");
    try {
      const r = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, action }),
      });
      const a = await r.json();
      if (!r.ok) {
        say(a.error || "Проверьте данные");
        return;
      }
      if (a.found) show(a.found);
      say(
        action === "call" && urgent
          ? done +
              " Подходящих парков для оповещения в радиусе 100 км · " +
              a.recipients
          : done,
      );
      if (a.order) booked?.(a.order);
    } catch {
      say("Проверьте соединение и обновите данные.");
    } finally {
      lock(false);
    }
  }
  function form(e: FormEvent<HTMLFormElement>, action: string, done: string) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void send(
      action,
      {
        id: Number(f.get("id")),
        vehicle: f.get("vehicle"),
        price: Number(f.get("price")),
        children: f.has("children"),
        consent: f.has("consent"),
        seats: Number(f.get("seats")),
        lat: Number(f.get("lat")),
        lon: Number(f.get("lon")),
        urgent,
      },
      done,
    );
  }
  const jobsList = (list: Job[]) => (
    <label>
      Заявка
      <select name="id" required defaultValue="">
        <option disabled value="">
          Выберите заказ
        </option>
        {list.map((j) => (
          <option key={j.id} value={j.id}>
            №{j.id} · {j.origin} → {j.destination} · {j.trip_date}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="rt-board dx" id="dispatch">
      <div className="rt-row">
        <div>
          <h2>
            <Radio size={23} />
            {admin
              ? "Контроль диспетчерской"
              : car
                ? "Диспетчерская"
                : "Помощь в пути"}
          </h2>
          <p>
            {car
              ? "Свободные машины, замены и планирование выручки"
              : admin
                ? "Срочные запросы и качество подачи"
                : "Автобусы рядом, замены и контроль подачи"}
          </p>
        </div>
        <button
          type="button"
          aria-label="Обновить диспетчерскую"
          onClick={() => {
            say("");
            tick(refresh + 1);
          }}
        >
          <RefreshCw size={16} />
        </button>
        {!car && (
          <button
            type="button"
            className="rt-go"
            aria-expanded={open}
            onClick={() => expand(!open)}
          >
            {open ? "Свернуть" : "Открыть"} · {calls.length}
          </button>
        )}
      </div>
      {open && (
        <>
          <div className="dx-tabs">
            {options.map(([name, Icon], i) =>
              !car && i !== 0 && i !== 4 && (admin || i !== 1) ? null : (
                <button
                  type="button"
                  key={name}
                  aria-pressed={tab === i}
                  onClick={() => {
                    go(i);
                    say("");
                  }}
                >
                  <Icon size={16} />
                  {i === 0 && !car ? "Замены" : name}
                  {i === 0
                    ? " · " + calls.length
                    : i === 2
                      ? " · " + chains.length
                      : ""}
                </button>
              ),
            )}
          </div>
          {msg && <strong role="status">{msg}</strong>}
          {!data && !msg && <p>Обновляем данные…</p>}
          {tab === 0 && (
            <>
              {car && (
                <>
                  <div className="rt-row">
                    <button
                      type="button"
                      className={urgent ? "dx-sos" : "dx-warn"}
                      onClick={() => sos(true)}
                    >
                      <Siren size={17} /> Срочная замена
                    </button>
                    <button
                      type="button"
                      aria-pressed={!urgent}
                      onClick={() => sos(false)}
                    >
                      Передать заказ
                    </button>
                  </div>
                  {data && !data.listed ? (
                    <p>Для обмена заказами опубликуйте карточку компании.</p>
                  ) : (
                    <form
                      onSubmit={(e) =>
                        form(
                          e,
                          "call",
                          "Запрос опубликован. Отклики появятся ниже.",
                        )
                      }
                      key={String(urgent)}
                    >
                      {!jobs.some(
                        (j) =>
                          !calls.some((c) => c.job === j.id) &&
                          (urgent || (j.status !== "paid" && !j.reported)),
                      ) && (
                        <p>
                          Нет подходящих заявок. Для оплаченных поездок доступна
                          срочная помощь.
                        </p>
                      )}
                      {jobsList(
                        jobs.filter(
                          (j) =>
                            !calls.some((c) => c.job === j.id) &&
                            (urgent || (j.status !== "paid" && !j.reported)),
                        ),
                      )}
                      {urgent && (
                        <Point label="Место замены для выбора ближайших парков. Запрос действует 2 часа. При оплате договоритесь с партнёром напрямую." />
                      )}
                      <label>
                        <input type="checkbox" required name="consent" />{" "}
                        Показать другим паркам города, дату, время, размер и тип
                        группы{" "}
                        {urgent ? "и уведомить ближайшие парки" : "на 48 часов"}
                      </label>
                      <button
                        className={urgent ? "dx-sos" : "rt-go"}
                        disabled={busy}
                      >
                        {urgent ? "Запросить помощь" : "Найти партнёра"}
                      </button>
                    </form>
                  )}
                </>
              )}
              {data && !calls.length && (
                <p>
                  {car
                    ? "Нет активных запросов. Здесь появятся также предложения других парков."
                    : "Сейчас нет запросов на замену."}
                </p>
              )}
              <div className="dx-grid">
                {calls.map((r) => (
                  <article key={r.id} className={r.urgent ? "dx-hot" : ""}>
                    <b>
                      {r.urgent ? "Срочная замена" : "Партнёрский запрос"} №
                      {r.id}
                    </b>
                    <small>
                      {r.job ? "Заявка №" + r.job + " · " : ""}до{" "}
                      {fmt(r.until_at)}
                    </small>
                    {admin ? (
                      <h3>
                        {r.carrier_name} · откликов {r.responses}
                      </h3>
                    ) : (
                      <>
                        <h3>
                          {r.origin} → {r.destination}
                        </h3>
                        <p>
                          {r.trip_date} · {r.trip_time} МСК · {r.passengers}{" "}
                          пасс. {r.children ? "· Детская группа" : ""}
                        </p>
                        {r.manual && (
                          <small>
                            Есть оплата или сообщение об оплате. Только
                            согласование помощи по телефону.
                          </small>
                        )}
                        {r.incoming && !r.offers.length && (
                          <form
                            onSubmit={(e) => form(e, "bid", "Отклик отправлен")}
                          >
                            <input type="hidden" name="id" value={r.id} />
                            <label>
                              Предложить машину
                              <select name="vehicle" required>
                                {vehicles
                                  .filter((v) => v.seats >= r.passengers)
                                  .map((v) => (
                                    <option value={v.id} key={v.id}>
                                      {v.model} · {v.seats} мест ·{" "}
                                      {v.id.slice(0, 6)}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <label>
                              Цена за автобус, ₽
                              <input
                                type="number"
                                min={100}
                                max={50000000}
                                name="price"
                                required
                              />
                            </label>
                            <small>
                              Проверьте график машины. Перевозчик увидит телефон
                              вашего парка для согласования.
                            </small>
                            <button disabled={busy}>Откликнуться</button>
                          </form>
                        )}
                        {r.offers.map((o) => (
                          <div className="dx-offer" key={o.id}>
                            <b>
                              {o.company_name} · {money(o.price)}
                            </b>
                            <span>
                              {o.model} · {o.seats} мест
                            </span>
                            <Rating s={o} />
                            <a href={"tel:" + o.phone.replace(/[^+0-9]/g, "")}>
                              {o.phone}
                            </a>
                            {car && !r.incoming && !r.selected && !r.manual && (
                              <button
                                disabled={busy}
                                onClick={() =>
                                  void send(
                                    "choose",
                                    { id: r.id, bid: o.id },
                                    "Ждём согласия заказчика",
                                  )
                                }
                              >
                                Предложить заказчику
                              </button>
                            )}
                            {r.incoming && (
                              <button
                                disabled={busy}
                                onClick={() => {
                                  if (confirm("Отозвать предложение?"))
                                    void send(
                                      "withdraw",
                                      { id: r.id, bid: o.id },
                                      "Отклик отозван",
                                    );
                                }}
                              >
                                Отозвать отклик
                              </button>
                            )}
                            {car && r.selected === o.id && (
                              <small>Ждём ответа заказчика</small>
                            )}
                            {!car && (
                              <>
                                <p>
                                  Старая заявка будет отменена. Партнёр получит
                                  маршрут и контакты в новой заявке, которую ему
                                  нужно подтвердить. Документы и переписка
                                  останутся в старой.
                                </p>
                                <button
                                  disabled={busy || r.manual}
                                  className="rt-go"
                                  onClick={() => {
                                    if (
                                      confirm(
                                        "Отменить заявку №" +
                                          r.job +
                                          ", передать маршрут и контакты компании «" +
                                          o.company_name +
                                          "» и создать заявку за " +
                                          money(o.price) +
                                          "?",
                                      )
                                    )
                                      void send(
                                        "accept",
                                        {
                                          id: r.id,
                                          bid: o.id,
                                          price: o.price,
                                          consent: true,
                                        },
                                        "Новая заявка создана",
                                      );
                                  }}
                                >
                                  Согласовать замену
                                </button>
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    void send(
                                      "decline",
                                      { id: r.id, bid: o.id },
                                      "Старый заказ сохранён",
                                    )
                                  }
                                >
                                  Отклонить
                                </button>
                              </>
                            )}
                          </div>
                        ))}
                        {car && !r.incoming && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void send(
                                "cancel",
                                { id: r.id },
                                "Поиск партнёра закрыт",
                              )
                            }
                          >
                            Закрыть запрос
                          </button>
                        )}
                      </>
                    )}
                  </article>
                ))}
              </div>
            </>
          )}
          {tab === 1 && (
            <>
              {car && (
                <>
                  <p>
                    Откройте поиск на два часа для свободной машины. Нужны
                    опубликованная карточка и включённый просмотр в ГЛОНАСС.
                    Другие пользователи увидят модель, места, примерное
                    расстояние и телефон парка.
                  </p>
                  <div className="dx-grid">
                    {vehicles.map((v) => {
                      const shared = Date.parse(v.nearby_until) > Date.now();
                      return (
                        <article key={v.id}>
                          <b>
                            {v.model} · {v.seats} мест · {v.id.slice(0, 6)}
                          </b>
                          <small>
                            {shared
                              ? "Разрешено до " + fmt(v.nearby_until)
                              : v.watching
                                ? "Просмотр включён"
                                : "Сначала включите просмотр ТС"}{" "}
                            ·{" "}
                            {v.last_fix
                              ? "Сигнал " + fmt(v.last_fix)
                              : "Нет сигнала"}
                          </small>
                          <button
                            disabled={busy || (!v.watching && !shared)}
                            onClick={() =>
                              void send(
                                "share",
                                { vehicle: v.id, enabled: !shared },
                                shared
                                  ? "Машина скрыта"
                                  : "Показ разрешён при наличии свежего сигнала",
                              )
                            }
                          >
                            {shared ? "Скрыть машину" : "Показывать до 2 часов"}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
              <form onSubmit={(e) => form(e, "near", "Поиск выполнен")}>
                <Point label="Место подачи. Поиск в радиусе примерно 100 км по сигналам за последние 5 минут." />
                <div className="rt-fields">
                  <label>
                    Пассажиров
                    <input
                      type="number"
                      min={1}
                      max={200}
                      required
                      defaultValue={1}
                      name="seats"
                    />
                  </label>
                  <label>
                    <input type="checkbox" name="children" /> Детская группа
                  </label>
                  <button className="rt-go" disabled={busy}>
                    Найти автобусы
                  </button>
                </div>
              </form>
              {found && (
                <small>
                  Найдено · {found.length}. Расстояние приблизительное по
                  прямой. Уточните подачу по телефону.
                </small>
              )}
              <div className="dx-grid">
                {found?.map((v, i) => (
                  <article key={i}>
                    <b>
                      ≈ {v.km} км · {v.company_name}
                    </b>
                    <h3>
                      {v.model} · {v.seats} мест
                    </h3>
                    <Rating s={v} />
                    <a href={"tel:" + v.phone.replace(/[^+0-9]/g, "")}>
                      {v.phone}
                    </a>
                  </article>
                ))}
              </div>
            </>
          )}
          {tab === 2 && (
            <>
              <p>
                Подбор из открытых тендеров по городу окончания назначенных
                рейсов. Запас от часа до суток после конца мониторинга.
                Проверьте адреса, длительность и график водителя.
              </p>
              {!chains.length && (
                <p>
                  Совпадений пока нет. Назначьте автобус на заказ в разделе
                  ГЛОНАСС.
                </p>
              )}
              <div className="dx-grid">
                {chains.map((v, i) => (
                  <article key={i}>
                    <b>
                      {v.back ? "Возврат в исходный город" : "Продолжение пути"}{" "}
                      · №{v.job}
                    </b>
                    <h3>
                      {v.from} → {v.via} → {v.to}
                    </h3>
                    <p>
                      {v.model} · запас {v.gap} мин · {v.passengers} пасс.
                    </p>
                    <small>Следующий выезд {fmt(v.at)}</small>
                    <button onClick={() => board?.(v.next)}>
                      К тендеру №{v.next}
                    </button>
                  </article>
                ))}
              </div>
            </>
          )}
          {car && (
            <div hidden={tab !== 3}>
              <div
                style={{
                  display: "grid",
                  gap: 16,
                  gridTemplateColumns: "minmax(0,1fr)",
                }}
              >
                <Costs jobs={jobs} />
              </div>
            </div>
          )}
          {tab === 4 && (
            <>
              <p>
                Доля завершённых заказов за 90 дней с зафиксированной подачей
                вовремя. Учитываем первый сигнал любого назначенного автобуса в
                радиусе 300 м от точки заказчика за 30 минут до подачи и до двух
                часов после. Допуск 5 минут. Без сигнала заказ пропускается.
              </p>
              {car && <Rating s={data?.stats?.[0]} />}
              {admin && !data?.stats?.length && (
                <p>Пока нет завершённых поездок с измерениями.</p>
              )}
              {admin &&
                data?.stats?.map((s, i) => (
                  <article key={i}>
                    <b>{s.company_name}</b>
                    <Rating s={s} />
                  </article>
                ))}
              {!admin && !car && (
                <form
                  onSubmit={(e) => form(e, "pin", "Точка подачи сохранена")}
                >
                  {jobsList(
                    jobs.filter(
                      (j) =>
                        ["approved", "paid"].includes(j.status) && !j.arrived,
                    ),
                  )}
                  <Point label="Укажите согласованную точку подачи минимум за 30 минут до выезда." />
                  <button className="rt-go" disabled={busy}>
                    Сохранить точку подачи
                  </button>
                </form>
              )}
              <div className="dx-grid">
                {jobs.map((j) => (
                  <article key={j.id}>
                    <b>
                      №{j.id} · {j.origin} → {j.destination}
                    </b>
                    <small>
                      {j.carrier_name} · {j.trip_date} · {j.trip_time}
                    </small>
                    {!car && <Rating s={j} />}
                    <span>
                      {j.arrived
                        ? "Прибытие " + fmt(j.arrived)
                        : j.planned
                          ? "Точка задана · прибытие пока не зафиксировано"
                          : "Точка подачи не указана"}
                    </span>
                  </article>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

"use client";
import RouteRadar from "@/components/RouteRadar";
import { useState, useEffect, type FormEvent } from "react";
import {
  BusFront,
  ArrowRight,
  ArrowLeftRight,
  Plus,
  RefreshCw,
  Clock3,
} from "lucide-react";
import { normalizeCityKey, type Trip } from "@/lib/types";
import ConsentChecks from "./ConsentChecks";
import "./returns.css";
type Ride = {
  id: number;
  origin: string;
  destination: string;
  departure: string;
  model: string;
  year: number;
  price: number;
  previous_price?: number;
  seats: number;
  company_name: string;
  children_allowed: boolean;
  notes: string;
  booking?: number;
  closed?: boolean;
  visible?: boolean;
};
type Props = {
  vehicles?: { id: string; model: string; seats: number; year: number }[];
  legs?: {
    id: number;
    origin: string;
    destination: string;
    tripDate: string;
  }[];
  search?: Trip;
  role?: string;
  onOrder?: (id: number) => void;
};
const day = (s: string) =>
  new Date(Date.parse(s) + 10800000).toISOString().slice(0, 10);
export default function Returns({
  vehicles,
  legs,
  search,
  role,
  onOrder,
}: Props) {
  const [departure, setDeparture] = useState(""),
    [chosen, setChosen] = useState("");
  const mine = !!vehicles;
  const [rows, set] = useState<Ride[]>([]),
    [version, reload] = useState(0),
    [notice, say] = useState(""),
    [busy, lock] = useState(false),
    [loading, wait] = useState(true);
  const [from, a] = useState(search?.origin || ""),
    [to, b] = useState(search?.destination || ""),
    [date, when] = useState(search?.date || ""),
    [count, seats] = useState(search?.passengers || 1),
    [edit, select] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/returns" + (mine ? "?mine=1" : ""), {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => {
        if (!ctrl.signal.aborted) {
          set(d.rows);
          wait(false);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          say("Не удалось загрузить рейсы. Обновите список.");
          wait(false);
        }
      });
    return () => ctrl.abort();
  }, [version, mine]);
  const visible = mine
    ? rows
    : rows.filter(
        (r) =>
          (!from || normalizeCityKey(from) === normalizeCityKey(r.origin)) &&
          (!to || normalizeCityKey(to) === normalizeCityKey(r.destination)) &&
          (!date || date === day(r.departure)) &&
          count <= r.seats &&
          (!search?.withChildren || r.children_allowed),
      );
  async function submit(payload: object, done: string) {
    lock(true);
    say("");
    try {
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        say(data.error || "Проверьте условия");
        if (res.status === 409) reload((v) => v + 1);
        return;
      }
      select(0);
      setChosen("");
      setDeparture("");
      say(done);
      reload((v) => v + 1);
      if (data.order) onOrder?.(data.order);
    } catch {
      say("Проверьте соединение и обновите список.");
    } finally {
      lock(false);
    }
  }
  function form(e: FormEvent<HTMLFormElement>, r?: Ride) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    void submit(
      r
        ? { ...f, action: "request", id: r.id, price: r.price }
        : { ...f, action: "post", origin: from, destination: to },
      r ? "Заявка в разделе «Мои заявки и чаты»" : "Предложение опубликовано",
    );
  }
  const cities = (
    <>
      <label>
        Откуда
        <input
          required={mine}
          maxLength={90}
          placeholder="Санкт-Петербург"
          value={from}
          onChange={(e) => a(e.target.value)}
        />
      </label>
      <button
        type="button"
        aria-label="Поменять города местами"
        onClick={() => {
          a(to);
          b(from);
        }}
      >
        <ArrowLeftRight size={17} />
      </button>
      <label>
        Куда
        <input
          required={mine}
          maxLength={90}
          placeholder="Москва"
          value={to}
          onChange={(e) => b(e.target.value)}
        />
      </label>
    </>
  );
  return (
    <section className="rt-board">
      <div className="rt-row">
        <div>
          <h2>
            <BusFront size={22} />
            {mine ? "Предложить обратный рейс" : "Обратные рейсы"}
          </h2>
          <p>
            {mine
              ? "Укажите, откуда и когда автобус поедет обратно. Заказчик увидит цену за весь автобус."
              : "Автобусы возвращаются в парк и готовы взять вашу группу. Цена за весь автобус."}
          </p>
        </div>
        <button
          type="button"
          aria-label="Обновить рейсы"
          onClick={() => {
            say("");
            reload((v) => v + 1);
          }}
        >
          <RefreshCw size={16} />
        </button>
        {mine && (
          <button
            type="button"
            className="rt-go"
            onClick={() => select(edit === -1 ? 0 : -1)}
          >
            <Plus size={16} />
            {edit === -1 ? "Свернуть" : "Создать предложение"}
          </button>
        )}
      </div>
      {mine && (
        <RouteRadar
          mode="carrier"
          vehicle={chosen}
          choose={(x, y, time, capacity) => {
            a(x);
            b(y);
            setDeparture(time);
            select(-1);
            setChosen(
              vehicles?.find((v) => v.id === chosen && v.seats >= capacity)
                ?.id ||
                vehicles
                  ?.filter((v) => v.seats >= capacity)
                  .sort((a, b) => a.seats - b.seats)[0]?.id ||
                "",
            );
            say("Проверьте машину и время выезда, укажите цену за автобус.");
            window.requestAnimationFrame(() =>
              document
                .getElementById("rt-publish")
                ?.scrollIntoView({ block: "center" }),
            );
          }}
        />
      )}
      {mine && edit === -1 && (
        <form id="rt-publish" onSubmit={(e) => form(e)}>
          {!!legs?.length && (
            <label>
              Заполнить по своему заказу
              <select
                defaultValue=""
                onChange={(e) => {
                  const leg = legs.find((l) => l.id === Number(e.target.value));
                  if (leg) {
                    a(leg.destination.split(",")[0].trim());
                    b(leg.origin.split(",")[0].trim());
                  }
                }}
              >
                <option value="">Выбрать исходный заказ</option>
                {legs.map((l) => (
                  <option key={l.id} value={l.id}>
                    №{l.id} · {l.tripDate} · {l.origin} → {l.destination}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="rt-fields">
            {cities}
            <label>
              Отправление по Москве
              <input
                type="datetime-local"
                required
                name="departure"
                value={departure}
                onChange={(e) => setDeparture(e.target.value)}
              />
            </label>
          </div>
          <div className="rt-fields">
            <label>
              Машина
              <select
                name="vehicle"
                required
                value={chosen}
                onChange={(e) => setChosen(e.target.value)}
              >
                <option value="" disabled>
                  Выберите ТС
                </option>
                {vehicles?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.model} · {v.year} · {v.seats} мест · {v.id.slice(0, 6)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Цена за автобус, ₽
              <input
                type="number"
                name="price"
                min={100}
                max={50000000}
                required
                placeholder="35 000"
              />
            </label>
          </div>
          <label>
            Условия поездки
            <input
              name="notes"
              maxLength={500}
              placeholder="Например, выезд можно сдвинуть на час"
            />
          </label>
          <label>
            <input type="checkbox" required name="publicationConsent" />{" "}
            Разрешаю опубликовать маршрут, время, машину, цену и условия.
            Проверил доступность ТС и убрал личные данные.
          </label>
          <button className="rt-go" disabled={busy}>
            Опубликовать рейс
          </button>
        </form>
      )}
      {!mine && (
        <div className="rt-fields">
          {cities}
          <label>
            Дата
            <input
              type="date"
              value={date}
              onChange={(e) => when(e.target.value)}
            />
          </label>
          <label>
            Пассажиров
            <input
              type="number"
              min={1}
              max={200}
              value={count || ""}
              onChange={(e) => seats(Number(e.target.value))}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              a("");
              b("");
              when("");
              seats(1);
              select(0);
            }}
          >
            Сбросить
          </button>
        </div>
      )}
      {!mine && role === "customer" && (
        <RouteRadar
          mode="customer"
          from={from}
          to={to}
          day={date}
          count={count}
          kids={search?.withChildren}
          booked={onOrder}
        />
      )}
      {!mine && !role && (
        <a href="/account?mode=login&role=customer">
          Войти, чтобы включить радар рейсов
        </a>
      )}
      {notice && <strong role="status">{notice}</strong>}
      {!visible.length && (
        <small>
          {loading
            ? "Загрузка…"
            : mine
              ? "У вас пока нет предложений на будущие даты."
              : "По этим условиям предложений пока нет. Можно выбрать перевозчика в каталоге ниже."}
        </small>
      )}
      {visible.map((r) => (
        <article key={r.id}>
          <div className="rt-row">
            <div>
              <h3>
                {r.origin} <ArrowRight size={18} /> {r.destination}
              </h3>
              <small>
                <Clock3 size={14} />{" "}
                {new Date(r.departure).toLocaleString("ru-RU", {
                  timeZone: "Europe/Moscow",
                  dateStyle: "medium",
                  timeStyle: "short",
                })}{" "}
                МСК · {r.model} · {r.year} г. · {r.seats} мест
              </small>
              <p>
                {!mine && r.company_name} {r.notes}
              </p>
            </div>
            <b>
              {r.previous_price && (
                <del>{r.previous_price.toLocaleString("ru-RU")} ₽ </del>
              )}{" "}
              {r.price.toLocaleString("ru-RU")} ₽
            </b>
            {mine ? (
              <>
                <strong>
                  {r.booking
                    ? "Заявка №" + r.booking
                    : r.closed
                      ? "Снято"
                      : r.visible
                        ? "Опубликовано"
                        : "Скрыто · проверьте доступность"}
                </strong>
                {!r.closed && !r.booking && r.price > 100 && (
                  <details>
                    <summary>Снизить цену</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit(
                          {
                            action: "reduce",
                            id: r.id,
                            price: Number(
                              new FormData(e.currentTarget).get("price"),
                            ),
                          },
                          "Новая цена опубликована",
                        );
                      }}
                    >
                      <label>
                        Новая цена за автобус, ₽
                        <input
                          type="number"
                          name="price"
                          min={100}
                          max={r.price - 1}
                          required
                        />
                      </label>
                      <button disabled={busy}>Опубликовать снижение</button>
                    </form>
                  </details>
                )}
                {!r.closed && (
                  <button
                    disabled={busy}
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          "Снять предложение? Уже полученная заявка сохранится.",
                        )
                      )
                        void submit(
                          { action: "close", id: r.id },
                          "Предложение снято",
                        );
                    }}
                  >
                    Снять
                  </button>
                )}
              </>
            ) : role === "customer" ? (
              <button
                className="rt-go"
                type="button"
                onClick={() => select(edit === r.id ? 0 : r.id)}
              >
                {edit === r.id ? "Свернуть" : "Запросить рейс"}
              </button>
            ) : !role ? (
              <a href="/account?mode=login&role=customer">Войти как заказчик</a>
            ) : null}
          </div>
          {!mine && edit === r.id && (
            <form onSubmit={(e) => form(e, r)}>
              <div className="rt-fields">
                <label>
                  Ваше имя
                  <input required name="name" maxLength={120} />
                </label>
                <label>
                  Телефон
                  <input required type="tel" name="phone" maxLength={40} />
                </label>
                <label>
                  Пассажиров
                  <input
                    required
                    type="number"
                    name="passengers"
                    min={1}
                    max={r.seats}
                    defaultValue={count}
                  />
                </label>
              </div>
              {r.children_allowed && (
                <label>
                  <input
                    type="checkbox"
                    name="children"
                    defaultChecked={!!search?.withChildren}
                  />{" "}
                  Детская перевозка
                </label>
              )}
              <label>
                Пожелания
                <input name="notes" maxLength={500} />
              </label>
              <ConsentChecks publication="Разрешаю передать контакты выбранному перевозчику." />
              <p>
                Заявка откроет чат. Дождитесь подтверждения перевозчика. Оплата
                сейчас не требуется.
              </p>
              <button className="rt-go" disabled={busy}>
                Отправить заявку
              </button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}

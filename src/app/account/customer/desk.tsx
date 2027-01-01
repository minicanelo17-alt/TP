"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import {
  LayoutDashboard,
  ClipboardList,
  MapPinned,
  MessagesSquare,
  FileText,
  Heart,
  ChartColumn,
  UserRound,
  Headphones,
  LogOut,
  Plus,
  Menu,
  X,
  ChevronRight,
  ArrowUpRight,
  BusFront,
  Radio,
  Send,
  Search,
  Clock3,
  ArrowRight,
  Download,
  Megaphone,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type { PublicUser } from "@/lib/auth";
import CustomerDeals from "@/components/CustomerDeals";
import { AttachmentList, type DealAttachment } from "@/components/DealFiles";
import { SupportDialog } from "@/components/AccountSupport";
import ConsentChecks from "@/components/ConsentChecks";
import Dispatch from "@/components/Dispatch";
import Returns from "@/components/Returns";
import { Documents, Prices } from "@/components/Operations";
import "@/components/fleet-monitor.css";
const MapView = dynamic(() => import("@/components/FleetMap"), { ssr: false });
type Job = {
  id: number;
  origin: string;
  destination: string;
  day: string;
  time: string;
  company: string;
  card: number;
  kids: boolean;
  contact: string;
  phone: string;
  organization: string;
  passengers: number;
  amount: number;
  status: string;
  updated: string;
  completed: string;
  reported: string;
  issue: string;
  finished: string;
  unread: number;
  preview: string;
  invoice: number;
  files: DealAttachment[];
};
type Company = {
  card: number;
  name: string;
  cities: string[];
  kids: boolean;
  rating?: number;
  percent?: number;
  samples?: number;
  tracking: boolean;
};
type Offer = {
  id: number;
  card: number;
  company: string;
  vehicle: string;
  price: number;
  comment: string;
  status: string;
};
type Tender = Pick<
  Job,
  "id" | "origin" | "destination" | "day" | "time" | "passengers" | "status"
> & { award: number; invited: number | null; offers: Offer[] };
type Run = {
  id: number;
  model: string;
  plate: string;
  order_id: number;
  lat: number | null;
  lon: number | null;
  eta: string;
  stage: string;
  fix: string;
  started: string;
  expires: string;
  pickup: string;
  origin: string;
  destination: string;
};
type Info = {
  replacements?: number;
  orders: Job[];
  companies: Company[];
  tenders: Tender[];
  saved: number[];
  user: PublicUser;
};
const nav = [
  ["home", "Обзор", LayoutDashboard],
  ["orders", "Мои заказы", ClipboardList],
  ["map", "Транспорт на карте", MapPinned],
  ["tenders", "Тендеры", Megaphone],
  ["offers", "Выгодные рейсы", Radio],
  ["messages", "Сообщения", MessagesSquare],
  ["docs", "Документы и счета", FileText],
  ["favorites", "Избранное", Heart],
  ["analytics", "Аналитика", ChartColumn],
  ["profile", "Мой профиль", UserRound],
] as const;
const statuses: Record<string, string> = {
  pending: "Ждёт ответа",
  approved: "Подтверждён",
  paid: "Оплачен",
  completed: "Завершён",
  cancelled: "Отменён",
  declined: "Отклонён",
};
const rub = (n: number) => n.toLocaleString("ru-RU") + " ₽";
const day = (s: string) =>
  s
    ? new Date(s.slice(0, 10) + "T12:00:00Z").toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Europe/Moscow",
      })
    : "Дата по согласованию";
const clock = (s: string) =>
  new Date(s).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  });
const stamp = (j: Job) =>
  Date.parse(j.day + "T" + j.time.slice(0, 5) + ":00+03:00");
const current = (j: Job) => ["pending", "approved", "paid"].includes(j.status);
const total = (j: Job) => j.invoice || j.amount || 0;
const route = (j: { origin: string; destination: string }) =>
  j.origin + " → " + j.destination;
const label = (j: Job) =>
  j.issue
    ? "Есть обращение"
    : j.finished && current(j)
      ? "Подтвердите поездку"
      : j.reported && current(j) && j.status !== "paid"
        ? "Оплата на проверке"
        : statuses[j.status];
const go = (dest: string) => {
  location.hash = dest;
  window.scrollTo(0, 0);
};
const chat = (n: number) => go("messages/" + n);
async function api(path: string, body?: object) {
  const r = await fetch("/api/" + path, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (r.status === 401 || (r.status === 403 && path === "customer")) {
    location.replace("/account?mode=login&next=%2Faccount%2Fcustomer");
    throw Error("Войдите заново");
  }
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Не удалось загрузить данные");
  return d;
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="cd-empty">{children}</div>;
}
function RequestForm({
  data,
  old,
  initial,
  kind,
  done,
}: {
  data: Info;
  old?: Job;
  initial: number;
  kind: string;
  done: (dest: string) => void;
}) {
  const [mode, choose] = useState(kind),
    [kids, toggle] = useState(old?.kids || false),
    [busy, lock] = useState(false),
    [error, say] = useState(""),
    [q, query] = useState(""),
    [ids, pick] = useState<number[]>(initial ? [initial] : []);
  const { user, companies, saved } = data;
  const suited = companies
    .filter((c) => !kids || c.kids)
    .sort(
      (a, b) => Number(saved.includes(b.card)) - Number(saved.includes(a.card)),
    );
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const f = Object.fromEntries(form);
    say("");
    if (!(Date.parse(f.date + "T" + f.time + ":00+03:00") > Date.now()))
      return say("Выберите будущую дату и время по Москве.");
    if (mode === "private" && !ids.length)
      return say("Выберите хотя бы один парк.");
    lock(true);
    try {
      const r = await api(
        mode === "direct"
          ? "orders"
          : mode === "private"
            ? "operations"
            : "tenders",
        {
          ...f,
          action: mode === "private" ? "invite" : undefined,
          invited: ids,
          fromDesk: true,
          isChildrenTrip: kids,
          children: kids,
          passengers: Number(f.passengers),
          carrierId: Number(f.carrierId),
          email: user.email,
        },
      );
      done(mode === "direct" ? "messages/" + r.id : "tenders/" + r.id);
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  };
  return (
    <form className="cd-box cd-flow" onSubmit={send}>
      <div className="cd-line">
        {[
          ["direct", "Заказ перевозчику"],
          ["public", "Открытый тендер"],
          ["private", "По приглашению"],
        ].map(([k, n]) => (
          <button
            disabled={busy}
            type="button"
            className="cd-btn"
            aria-pressed={mode === k}
            key={k}
            onClick={() => {
              choose(k);
              say("");
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <h2>{old ? "Повторить заказ №" + old.id : "Маршрут и время"}</h2>
      <div className="cd-fields">
        <label>
          Откуда
          <input
            name="origin"
            required
            maxLength={180}
            defaultValue={old?.origin}
            placeholder="Город и адрес подачи"
          />
        </label>
        <label>
          Куда
          <input
            required
            name="destination"
            maxLength={180}
            defaultValue={old?.destination}
            placeholder="Конечная точка"
          />
        </label>
        <label>
          Дата выезда
          <input type="date" required name="date" />
        </label>
        <label>
          Время по Москве
          <input
            type="time"
            required
            name="time"
            defaultValue={old?.time || "09:00"}
          />
        </label>
        <label>
          Пассажиров
          <input
            type="number"
            min={1}
            max={200}
            required
            name="passengers"
            defaultValue={old?.passengers || 1}
          />
        </label>
        {mode === "public" && (
          <label>
            Бюджет, ₽
            <input
              type="number"
              name="targetBudget"
              min={100}
              max={50000000}
              placeholder="По договорённости"
            />
          </label>
        )}
      </div>
      <label>
        <input
          type="checkbox"
          checked={kids}
          onChange={(e) => {
            toggle(e.target.checked);
            pick([]);
          }}
        />{" "}
        Детская перевозка
      </label>
      {mode === "direct" && (
        <label>
          Перевозчик
          <select
            key={String(kids)}
            required
            name="carrierId"
            defaultValue={
              suited.some((c) => c.card === (initial || old?.card))
                ? initial || old?.card
                : ""
            }
          >
            <option value="">Выберите компанию</option>
            {suited.map((c) => (
              <option key={c.card} value={c.card}>
                {saved.includes(c.card) ? "♥ " : ""}
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode === "private" && (
        <>
          <input
            placeholder="Найти компанию или город"
            aria-label="Фильтр приглашений"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          <div className="cd-pick">
            {suited
              .filter((c) =>
                (c.name + " " + (c.cities || []).join(" "))
                  .toLowerCase()
                  .includes(q.toLowerCase()),
              )
              .map((c) => (
                <label key={c.card}>
                  <input
                    type="checkbox"
                    checked={ids.includes(c.card)}
                    onChange={(e) =>
                      pick(
                        e.target.checked
                          ? [...ids, c.card]
                          : ids.filter((i) => i !== c.card),
                      )
                    }
                  />{" "}
                  {saved.includes(c.card) ? "♥ " : ""}
                  {c.name}
                </label>
              ))}
          </div>
          <small>Выбрано {ids.length} из 50 возможных</small>
        </>
      )}
      {mode !== "public" && !suited.length && (
        <p>
          Нет доступных компаний с этим допуском. Можно создать открытый тендер.
        </p>
      )}
      <h2>Контакты</h2>
      <div className="cd-fields">
        <label>
          Имя
          <input
            required
            name="contactName"
            defaultValue={old?.contact || user.name}
            maxLength={120}
          />
        </label>
        <label>
          Телефон
          <input
            required
            name="phone"
            type="tel"
            defaultValue={old?.phone || user.phone || ""}
            maxLength={40}
          />
        </label>
        <label>
          Организация{mode === "private" ? " *" : ""}
          <input
            required={mode === "private"}
            name="organization"
            maxLength={150}
            defaultValue={old?.organization || user.companyName || ""}
          />
        </label>
        <label>
          Почта
          <input readOnly value={user.email} />
        </label>
      </div>
      <label>
        Пожелания
        <textarea
          name="notes"
          maxLength={1000}
          placeholder="Багаж, остановки, требования к автобусу"
        />
      </label>
      <ConsentChecks
        key={mode}
        publication={
          mode === "direct"
            ? "Передать маршрут и контакты выбранному перевозчику"
            : mode === "private"
              ? "Передать данные поездки и контакты приглашённым паркам"
              : "Опубликовать маршрут и контакты на бирже для перевозчиков"
        }
      />
      {error && <strong role="alert">{error}</strong>}
      <button disabled={busy} className="cd-primary">
        {busy
          ? "Отправляем…"
          : mode === "direct"
            ? "Отправить заявку"
            : mode === "private"
              ? "Пригласить перевозчиков"
              : "Опубликовать тендер"}
        <Send size={17} />
      </button>
    </form>
  );
}
function Analytics({ orders }: { orders: Job[] }) {
  const [month, set] = useState(""),
    [year, choose] = useState("");
  const eligible = orders.filter((o) =>
    ["paid", "completed"].includes(o.status),
  );
  const period = (j: Job) =>
    j.day || j.completed?.slice(0, 10) || j.updated.slice(0, 10);
  const rows = eligible.filter(
    (o) =>
      (!month || period(o).slice(5, 7) === month) &&
      (!year || period(o).startsWith(year)),
  );
  const sum = rows.reduce((s, j) => s + total(j), 0);
  const group = (f: (j: Job) => string) => {
    const m = new Map<string, number>();
    for (const o of rows) m.set(f(o), (m.get(f(o)) || 0) + total(o));
    return [...m.entries()];
  };
  const csv = () => {
    const quote = (s: unknown) =>
      '"' +
      String(s)
        .replace(/^(\s*[=+@-])/, "'$1")
        .replaceAll('"', '""') +
      '"';
    const text = [
      ["Заказ", "Дата", "Маршрут", "Парк", "Статус", "Сумма, ₽"],
      ...rows.map((o) => [
        o.id,
        period(o),
        route(o),
        o.company,
        statuses[o.status],
        total(o),
      ]),
    ]
      .map((r) => r.map(quote).join(";"))
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "TransPort-" + (year || "all") + "-" + month + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const bars = (name: string, list: [string, number][]) => {
    const max = Math.max(1, ...list.map((x) => x[1]));
    return (
      <article className="cd-box cd-flow">
        <h2>{name}</h2>
        {list.slice(0, 12).map(([k, v]) => (
          <div key={k}>
            <div className="cd-line">
              <span>{k}</span>
              <b>{rub(v)}</b>
            </div>
            <div className="cd-bar">
              <i style={{ width: (100 * v) / max + "%" }} />
            </div>
          </div>
        ))}
      </article>
    );
  };
  return (
    <>
      <div className="cd-line">
        <select
          aria-label="Год"
          value={year}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">Все годы</option>
          {[...new Set(eligible.map((o) => period(o).slice(0, 4)))]
            .sort()
            .reverse()
            .map((y) => (
              <option key={y}>{y}</option>
            ))}
        </select>
        <select
          aria-label="Месяц"
          value={month}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">Все месяцы</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={String(i + 1).padStart(2, "0")}>
              {new Date(2020, i, 1).toLocaleDateString("ru-RU", {
                month: "long",
              })}
            </option>
          ))}
        </select>
        <button className="cd-btn" disabled={!rows.length} onClick={csv}>
          <Download size={16} />
          Выгрузить CSV
        </button>
      </div>
      <p>
        По дате поездки для оплаченных и завершённых заказов. Берём последний
        счёт или сумму заявки. Если дата поездки не указана, используем дату
        завершения или обновления. Фактические переводы площадка не проверяет.
      </p>
      <div className="cd-grid">
        {[
          ["Сумма", rub(sum)],
          ["Средний заказ", rub(Math.round(sum / (rows.length || 1)))],
          ["Заказов", rows.length],
          ["Завершено", rows.filter((j) => j.status === "completed").length],
        ].map(([k, v]) => (
          <article className="cd-box" key={k}>
            <small>{k}</small>
            <h2>{v}</h2>
          </article>
        ))}
      </div>
      {rows.length ? (
        <>
          {bars(
            "По месяцам",
            group((o) => period(o).slice(0, 7)).sort((a, b) =>
              b[0].localeCompare(a[0]),
            ),
          )}
          {bars(
            "По перевозчикам",
            group((o) => o.company).sort((a, b) => b[1] - a[1]),
          )}
          {bars(
            "По маршрутам",
            group(route).sort((a, b) => b[1] - a[1]),
          )}
        </>
      ) : (
        <Empty>За выбранный период нет расходов.</Empty>
      )}
    </>
  );
}
export default function Desk({ user }: { user: PublicUser }) {
  const [data, set] = useState<Info>({
      orders: [],
      tenders: [],
      companies: [],
      saved: [],
      user,
    }),
    [loaded, ready] = useState(false),
    [runs, track] = useState<Run[]>([]),
    [locationError, warn] = useState(false),
    [path, move] = useState("home"),
    [menu, drawer] = useState(false),
    [slim, fold] = useState(false),
    [help, support] = useState(false),
    [q, search] = useState(""),
    [filter, status] = useState(""),
    [note, say] = useState(""),
    [problem, fail] = useState(""),
    [busy, lock] = useState(false),
    [local, legacy] = useState<number[]>([]);
  const [page, arg] = path.split("/"),
    id = Number(arg) || 0;
  const { orders, companies, saved, tenders, user: me } = data;
  const title =
    nav.find((n) => n[0] === page)?.[1] ||
    (page === "new" ? "Новая поездка" : "Обзор");
  const reload = useCallback(async () => {
    try {
      const d = await api("customer");
      if (d.user.id !== user.id) {
        location.reload();
        return;
      }
      set(d);
      ready(true);
      fail("");
    } catch (e) {
      fail((e as Error).message);
    }
  }, [user.id]);
  const read = useCallback(
    (n: number) =>
      set((old) => ({
        ...old,
        orders: old.orders.map((j) => (j.id === n ? { ...j, unread: 0 } : j)),
      })),
    [],
  );
  useEffect(() => {
    function change() {
      const next = location.hash.slice(1);
      move(
        nav.some((n) => n[0] === next.split("/")[0]) || next.startsWith("new")
          ? next
          : "home",
      );
      drawer(false);
      search("");
      status("");
      say("");
      window.scrollTo(0, 0);
      void reload();
    }
    change();
    window.addEventListener("hashchange", change);
    const timer = setInterval(() => {
      if (!document.hidden) void reload();
    }, 45000);
    try {
      const f = JSON.parse(
        localStorage.getItem("tp_local_db_v1") || "{}",
      ).favorites;
      if (Array.isArray(f)) legacy(f.filter(Number.isInteger));
    } catch {}
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", change);
    };
  }, [reload]);
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const d = await api("fleet?role=customer&scope=mine");
        if (alive) {
          track(d.runs);
          warn(false);
        }
      } catch {
        if (alive) {
          track([]);
          warn(true);
        }
      }
    };
    void refresh();
    const t = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15000);
    const resume = () => {
      if (document.hidden) track([]);
      else void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  const mutate = async (body: object, ok: string, url = "customer") => {
    lock(true);
    say("");
    try {
      const result = await api(url, body);
      await reload();
      if (result.order) chat(result.order);
      else say(ok);
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  };
  const favorite = (n: number) =>
    void mutate(
      { action: "favorite", id: n, saved: !saved.includes(n) },
      saved.includes(n) ? "Удалено из избранного" : "Компания сохранена",
    );
  const live = runs.filter(
    (r) =>
      Date.parse(r.started) <= Date.now() && Date.parse(r.expires) > Date.now(),
  );
  const points = (list: Run[]) =>
    list.flatMap((r) =>
      r.lat != null && r.lon != null && Date.now() - Date.parse(r.fix) < 90000
        ? [
            {
              id: r.id,
              model: r.model,
              lat: r.lat,
              lon: r.lon,
              order_id: r.order_id,
            },
          ]
        : [],
    );
  const upcoming = orders
    .filter(
      (j) =>
        ["approved", "paid"].includes(j.status) &&
        !j.finished &&
        stamp(j) >= Date.now(),
    )
    .sort((a, b) => stamp(a) - stamp(b));
  const next =
    orders.find((j) => live.some((r) => r.order_id === j.id)) ||
    upcoming[0] ||
    orders.find((j) => j.status === "pending");
  const unread = orders.reduce((s, j) => s + j.unread, 0);
  const bids = tenders
    .filter((t) => t.status === "open")
    .reduce((s, t) => s + t.offers.length, 0);
  const badges: Record<string, number> = {
    messages: unread,
    tenders: bids,
    map: live.length,
    favorites: saved.length,
  };
  const selected = orders.find((j) => j.id === id);
  const filtered = orders.filter(
    (j) =>
      [route(j), j.company, j.id, j.preview, ...j.files.map((f) => f.fileName)]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()) &&
      (!filter ||
        filter === j.status ||
        (filter === "live" && live.some((r) => r.order_id === j.id)) ||
        (filter === "current" && current(j)) ||
        (filter === "unread" && j.unread)),
  );
  const dateText = (j: Job) =>
    day(j.day) + (j.day ? " · " + j.time + " МСК" : "");
  const buttonNav = (n: (typeof nav)[number], bottom = false) => {
    const [k, name, Icon] = n;
    return (
      <button
        key={k}
        title={name}
        aria-label={name}
        aria-current={page === k ? "page" : undefined}
        onClick={() => {
          drawer(false);
          go(k);
        }}
      >
        <Icon size={19} />
        <span>
          {bottom
            ? (
                {
                  home: "Обзор",
                  orders: "Заказы",
                  map: "Карта",
                  messages: "Чаты",
                } as Record<string, string>
              )[k]
            : name}
        </span>
        {badges[k] > 0 && <i>{badges[k]}</i>}
      </button>
    );
  };
  const row = (j: Job) => (
    <article key={j.id} className="cd-box cd-ride">
      <div className="cd-line">
        <small>
          № {j.id} · {dateText(j)}
        </small>
        <span className="cd-tag">
          {live.some((r) => r.order_id === j.id) ? "Идёт мониторинг" : label(j)}
        </span>
      </div>
      <h3>{route(j)}</h3>
      <p>
        {j.company} · {j.passengers} пасс. {j.kids ? "· Детская группа" : ""}{" "}
        {total(j) ? " · " + rub(total(j)) : ""}
      </p>
      <div className="cd-line">
        <button className="cd-btn" onClick={() => chat(j.id)}>
          <MessagesSquare size={16} />
          Открыть заказ {j.unread ? " · " + j.unread : ""}
        </button>
        {runs.some((r) => r.order_id === j.id) && (
          <button className="cd-btn" onClick={() => go("map/" + j.id)}>
            На карте
          </button>
        )}
        <button className="cd-link" onClick={() => go("new/" + j.id)}>
          Повторить заказ
        </button>
      </div>
    </article>
  );
  const controls = (
    <div className="cd-line">
      <input
        type="search"
        value={q}
        onChange={(e) => search(e.target.value)}
        aria-label="Поиск по заказам"
        placeholder="Маршрут, парк, номер или файл"
      />
      <select
        aria-label="Статус заказа"
        value={filter}
        onChange={(e) => status(e.target.value)}
      >
        <option value="">Все заказы</option>
        <option value="current">Активные</option>
        <option value="live">Идёт мониторинг</option>
        <option value="unread">С новыми сообщениями</option>
        {Object.entries(statuses).map(([k, v]) => (
          <option value={k} key={k}>
            {v}
          </option>
        ))}
      </select>
    </div>
  );
  const viewRuns = runs.filter((r) => !id || r.order_id === id);
  const map = (list: Run[]) =>
    points(list).length ? (
      <MapView points={points(list)} />
    ) : (
      <Empty>
        {locationError
          ? "Не удалось обновить ГЛОНАСС. Повторим запрос автоматически."
          : list.length
            ? "Нет свежего сигнала. Проверьте время начала показа."
            : "Перевозчик ещё не назначил автобус с отслеживанием."}
      </Empty>
    );
  const stats = [
    ["orders", "Активные заказы", orders.filter(current).length, ClipboardList],
    ["tenders", "Предложения", bids, Megaphone],
    ["map", "На связи", points(live).length, BusFront],
    ["messages", "Новые сообщения", unread, MessagesSquare],
  ] as const;
  const legacyCards = companies.filter(
    (c) => local.includes(c.card) && !saved.includes(c.card),
  );
  return (
    <div className={"cd " + (menu ? "cd-show " : "") + (slim ? "cd-slim" : "")}>
      {menu && (
        <button
          aria-label="Скрыть меню"
          className="cd-shade"
          onClick={() => drawer(false)}
        />
      )}
      <aside className="cd-side">
        <a className="cd-logo" href="/">
          <img width="36" height="36" src="/tp-mark.svg" alt="TransPort" />
          <span>
            Trans<span>Port</span>
          </span>
        </a>
        <button
          className="cd-fold"
          onClick={() => fold(!slim)}
          aria-label="Свернуть или развернуть меню"
        >
          {slim ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
        <nav aria-label="Разделы кабинета">{nav.map((n) => buttonNav(n))}</nav>
        <div className="cd-tail">
          <button
            onClick={() => {
              drawer(false);
              support(true);
            }}
            title="Поддержка"
          >
            <Headphones size={18} />
            <span>Поддержка</span>
          </button>
          <button
            title="Выйти"
            onClick={async () => {
              try {
                await api("auth/logout", {});
                location.replace("/");
              } catch {
                say("Не удалось выйти. Повторите попытку.");
              }
            }}
          >
            <LogOut size={18} />
            <span>Выйти</span>
          </button>
        </div>
      </aside>
      <main className="cd-main">
        <div className="cd-top">
          <button
            aria-label="Меню"
            className="cd-mobile"
            onClick={() => drawer(true)}
          >
            <Menu size={22} />
          </button>
          <span>Кабинет заказчика</span>
          <a href="/" aria-label="Поиск транспорта">
            <Search size={16} /> <span>Поиск транспорта</span>
          </a>
          <button aria-label="Профиль" onClick={() => go("profile")}>
            <i>{me.name.slice(0, 1)}</i>
            <span>{me.name}</span>
          </button>
        </div>
        <div className="cd-line cd-heading">
          <h1>{title}</h1>
          <button
            className="cd-icon"
            aria-label="Обновить"
            onClick={() => void reload()}
          >
            <RefreshCw size={17} />
          </button>
          <button className="cd-primary" onClick={() => go("new")}>
            <Plus size={18} />
            Заказать транспорт
          </button>
        </div>
        {(problem || note) && (
          <div role="status" className="cd-note">
            {problem || note}
            <button
              aria-label="Скрыть"
              onClick={() => {
                fail("");
                say("");
              }}
            >
              <X size={18} />
            </button>
          </div>
        )}
        {!!data.replacements && page !== "map" && (
          <button className="cd-note" onClick={() => go("map")}>
            Ждут решения · замены автобуса ({data.replacements})
            <ChevronRight size={17} />
          </button>
        )}
        {!loaded ? (
          <Empty>{problem ? "Повторите загрузку" : "Загружаем поездки…"}</Empty>
        ) : (
          <>
            {page === "home" && (
              <>
                <div className="cd-grid">
                  {stats.map(([k, n, v, Icon]) => (
                    <button
                      key={k}
                      className="cd-box cd-stat"
                      onClick={() => go(k)}
                    >
                      <Icon size={21} />
                      <strong>{v}</strong>
                      <span>{n}</span>
                    </button>
                  ))}
                </div>
                <section className="cd-hero">
                  <div>
                    <small>
                      <Clock3 size={15} />
                      {next
                        ? live.some((r) => r.order_id === next.id)
                          ? "Автобус назначен"
                          : next.status === "pending"
                            ? "Ожидает ответа"
                            : "Ближайшая поездка"
                        : "Первая поездка"}
                    </small>
                    <h2>{next ? route(next) : "Куда отправимся?"}</h2>
                    <p>
                      {next
                        ? dateText(next) + " · " + next.passengers + " пасс."
                        : "Выберите автобус в каталоге или соберите предложения от нескольких парков."}
                    </p>
                    <div className="cd-line">
                      <button
                        className="cd-primary"
                        onClick={() =>
                          next ? chat(next.id) : location.assign("/")
                        }
                      >
                        {next ? "Заказ №" + next.id : "Найти автобус"}
                        <ArrowUpRight size={17} />
                      </button>
                      <button
                        className="cd-btn"
                        onClick={() => go("new/public")}
                      >
                        Создать тендер
                      </button>
                    </div>
                  </div>
                </section>
                <div className="cd-columns">
                  <div className="cd-flow">
                    <div className="cd-line">
                      <h2>Последние заказы</h2>
                      <button className="cd-link" onClick={() => go("orders")}>
                        Все заказы <ChevronRight size={16} />
                      </button>
                    </div>
                    {orders.slice(0, 3).map(row)}
                    {!orders.length && (
                      <Empty>
                        Здесь появятся заявки и ответы перевозчиков.
                      </Empty>
                    )}
                  </div>
                  <div className="cd-flow">
                    <h2>Быстрый доступ</h2>
                    <article className="cd-box">
                      {[nav[2], nav[4], nav[6], nav[7]].map(([k, n, Icon]) => (
                        <button
                          className="cd-short"
                          key={k}
                          onClick={() => go(k)}
                        >
                          <Icon size={19} />
                          {n}
                          <ChevronRight size={17} />
                        </button>
                      ))}
                    </article>
                    {points(live).length > 0 && map(live)}
                    {orders
                      .filter((j) => current(j) && j.finished)
                      .map((j) => (
                        <button
                          className="cd-btn"
                          key={j.id}
                          onClick={() => chat(j.id)}
                        >
                          Подтвердить поездку №{j.id}
                        </button>
                      ))}
                  </div>
                </div>
              </>
            )}
            {page === "new" && (
              <RequestForm
                key={path}
                data={data}
                old={selected}
                initial={Number(path.split("/")[2]) || 0}
                kind={arg === "public" || arg === "private" ? arg : "direct"}
                done={go}
              />
            )}
            {page === "orders" && (
              <>
                {controls}
                {filtered.map(row)}
                {!filtered.length && (
                  <Empty>Нет заказов по этим условиям.</Empty>
                )}
              </>
            )}
            {page === "messages" &&
              (selected ? (
                <>
                  <div className="cd-line">
                    <button className="cd-btn" onClick={() => go("messages")}>
                      Все чаты
                    </button>
                    <button className="cd-btn" onClick={() => go("new/" + id)}>
                      Повторить заказ
                    </button>
                  </div>
                  <CustomerDeals
                    key={id}
                    autoOpenId={id}
                    compact
                    onRead={read}
                    onFindCarrier={() => location.assign("/")}
                  />
                </>
              ) : (
                <>
                  {controls}
                  {filtered.map((j) => (
                    <button
                      className="cd-box cd-chat"
                      key={j.id}
                      onClick={() => chat(j.id)}
                    >
                      <div className="cd-line">
                        <h3>
                          {j.company} · №{j.id}
                        </h3>
                        <span className="cd-tag">
                          {j.unread ? j.unread + " новых" : label(j)}
                        </span>
                      </div>
                      <p>{route(j)}</p>
                      <small>{j.preview || "Открыть переписку"}</small>
                    </button>
                  ))}
                  {!filtered.length && (
                    <Empty>Переписки появятся после отправки заявки.</Empty>
                  )}
                </>
              ))}
            {page === "map" && (
              <>
                <div className="cd-line">
                  <select
                    value={id || ""}
                    aria-label="Показать заказ"
                    onChange={(e) => go("map/" + e.target.value)}
                  >
                    <option value="">Все назначения</option>
                    {orders
                      .filter((o) => runs.some((r) => r.order_id === o.id))
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          №{o.id} · {route(o)}
                        </option>
                      ))}
                  </select>
                  <small>
                    Свежий сигнал · {points(viewRuns).length} из{" "}
                    {viewRuns.length}
                  </small>
                </div>
                {map(viewRuns)}
                {viewRuns.map((r) => (
                  <article key={r.id} className="cd-box cd-flow">
                    <div className="cd-line">
                      <h3>
                        {r.model} {r.plate} · №{r.order_id}
                      </h3>
                      <span className="cd-tag">{r.stage}</span>
                    </div>
                    <p>
                      {route(r)} · Подача {r.pickup}
                    </p>
                    <small>
                      {r.fix
                        ? "Сигнал " + day(r.fix) + " · " + clock(r.fix)
                        : "Ожидаем сигнал"}{" "}
                      {r.eta ? " · Прибытие " + clock(r.eta) + " МСК" : ""}
                    </small>
                    <button className="cd-btn" onClick={() => chat(r.order_id)}>
                      Детали рейса и связь с парком
                    </button>
                  </article>
                ))}
                <Dispatch role="customer" expanded booked={chat} />
              </>
            )}
            {page === "offers" && (
              <>
                <Returns role="customer" onOrder={chat} />
                <Prices />
              </>
            )}
            {page === "tenders" && (
              <>
                <div className="cd-line">
                  <button
                    className="cd-primary"
                    onClick={() => go("new/public")}
                  >
                    Открытый тендер
                  </button>
                  <button className="cd-btn" onClick={() => go("new/private")}>
                    Пригласить парки
                  </button>
                </div>
                {!tenders.length && (
                  <Empty>
                    Создайте тендер, чтобы сравнить предложения парков.
                  </Empty>
                )}
                {[...tenders]
                  .sort((a, b) => Number(b.id === id) - Number(a.id === id))
                  .map((t) => (
                    <article className="cd-box cd-flow" key={t.id}>
                      <div className="cd-line">
                        <small>
                          ТЗ-{t.id} ·{" "}
                          {t.invited
                            ? "Приглашено " + t.invited
                            : "Открытая биржа"}
                        </small>
                        <span className="cd-tag">
                          {t.status === "open"
                            ? "Приём предложений"
                            : t.award
                              ? "Победитель выбран"
                              : "Закрыт"}
                        </span>
                      </div>
                      <h2>{route(t)}</h2>
                      <p>
                        {day(t.day)} · {t.time} МСК · {t.passengers} пасс.
                      </p>
                      {!!t.offers.length && (
                        <>
                          <div className="cd-table">
                            <table>
                              <thead>
                                <tr>
                                  {[
                                    "Компания",
                                    "Предложение",
                                    "Цена",
                                    "Оценка",
                                    "Вовремя",
                                    "ГЛОНАСС",
                                    "Выбор",
                                  ].map((n) => (
                                    <th key={n}>{n}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {t.offers.map((o) => {
                                  const c = companies.find(
                                    (x) => x.card === o.card,
                                  );
                                  return (
                                    <tr key={o.id}>
                                      <td>{o.company}</td>
                                      <td>
                                        {o.vehicle}
                                        <small>{o.comment}</small>
                                      </td>
                                      <td>{rub(o.price)}</td>
                                      <td>{c?.rating || "—"}</td>
                                      <td>
                                        {c?.samples
                                          ? c.percent + "% из " + c.samples
                                          : "—"}
                                      </td>
                                      <td>
                                        {c?.tracking
                                          ? "Подключён"
                                          : "Нет данных"}
                                      </td>
                                      <td>
                                        {t.status === "open" ? (
                                          <button
                                            className="cd-btn"
                                            disabled={busy || !c || !t.day}
                                            onClick={() => {
                                              if (
                                                confirm(
                                                  "Создать заявку в " +
                                                    o.company +
                                                    " на " +
                                                    rub(o.price) +
                                                    " и закрыть тендер?",
                                                )
                                              )
                                                void mutate(
                                                  {
                                                    action: "award",
                                                    id: t.id,
                                                    offer: o.id,
                                                    price: o.price,
                                                    vehicle: o.vehicle,
                                                    comment: o.comment,
                                                  },
                                                  "Заказ создан",
                                                  "operations",
                                                );
                                            }}
                                          >
                                            Выбрать
                                          </button>
                                        ) : o.status === "accepted" ? (
                                          "Выбран"
                                        ) : (
                                          "—"
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          <small>
                            Показатели относятся к парку. Уточните год выпуска и
                            наличие датчика на предложенной машине. Для выбора
                            требуются дата и активная карточка компании.
                          </small>
                        </>
                      )}
                      {!t.offers.length && <p>Предложений пока нет.</p>}
                      {t.award ? (
                        <button
                          className="cd-btn"
                          onClick={() => chat(t.award)}
                        >
                          Заказ №{t.award}
                        </button>
                      ) : (
                        t.status === "open" && (
                          <button
                            className="cd-link"
                            disabled={busy}
                            onClick={() => {
                              if (confirm("Закрыть тендер без выбора?"))
                                void mutate(
                                  { action: "close", id: t.id },
                                  "Тендер закрыт",
                                  "operations",
                                );
                            }}
                          >
                            Закрыть без выбора
                          </button>
                        )
                      )}
                    </article>
                  ))}
              </>
            )}
            {page === "docs" && (
              <>
                {controls}
                <button className="cd-link" onClick={() => go("analytics")}>
                  Выгрузить расходы за период <Download size={15} />
                </button>
                {filtered
                  .filter(
                    (j) =>
                      j.files.length ||
                      j.invoice ||
                      j.reported ||
                      j.status === "paid" ||
                      j.status === "completed",
                  )
                  .map((j) => (
                    <article className="cd-box cd-flow" key={j.id}>
                      <small>
                        №{j.id} · {dateText(j)} · {j.company}
                      </small>
                      <h3>{route(j)}</h3>
                      <p>
                        {label(j)} ·{" "}
                        {j.invoice
                          ? "Счёт " + rub(j.invoice)
                          : "Сумма " + rub(j.amount)}
                      </p>
                      <AttachmentList files={j.files} />
                      {!!j.files.length && (
                        <Documents order={j.id} role="customer" />
                      )}
                      <button className="cd-btn" onClick={() => chat(j.id)}>
                        Счёт и переписка
                      </button>
                    </article>
                  ))}
                {!filtered.some(
                  (j) =>
                    j.files.length ||
                    j.invoice ||
                    j.reported ||
                    j.status === "paid" ||
                    j.status === "completed",
                ) && <Empty>Нет счетов или документов по этим условиям.</Empty>}
              </>
            )}
            {page === "favorites" && (
              <>
                <div className="cd-line">
                  <h2>Мои перевозчики</h2>
                  <a className="cd-btn" href="/">
                    В каталог <ArrowRight size={17} />
                  </a>
                </div>
                {!saved.length && (
                  <Empty>
                    Нажмите на сердце в каталоге, чтобы сохранить компанию в
                    кабинете.
                  </Empty>
                )}
                {saved.map((n) => {
                  const c = companies.find((x) => x.card === n);
                  return (
                    <article className="cd-box cd-flow" key={n}>
                      <div className="cd-line">
                        <h3>{c?.name || "Карточка №" + n}</h3>
                        <button
                          className="cd-link"
                          disabled={busy}
                          onClick={() => favorite(n)}
                        >
                          Убрать из избранного
                        </button>
                      </div>
                      <p>
                        {c?.cities?.join(", ") ||
                          "Доступность уточните в каталоге"}
                      </p>
                      <div className="cd-line">
                        <a className="cd-btn" href={"/?carrier=" + n}>
                          Карточка
                        </a>
                        {c && (
                          <>
                            <button
                              className="cd-primary"
                              onClick={() => go("new/direct/" + n)}
                            >
                              Заказать
                            </button>
                            <button
                              className="cd-btn"
                              onClick={() => go("new/private/" + n)}
                            >
                              Пригласить в тендер
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
                {!!legacyCards.length && (
                  <details className="cd-box">
                    <summary>Старые закладки этого браузера</summary>
                    <p>
                      Если это ваш список, перенесите нужные компании в аккаунт.
                    </p>
                    {legacyCards.map((c) => (
                      <button
                        className="cd-short"
                        key={c.card}
                        disabled={busy}
                        onClick={() => favorite(c.card)}
                      >
                        <Plus size={16} />
                        {c.name}
                      </button>
                    ))}
                  </details>
                )}
              </>
            )}
            {page === "analytics" && <Analytics orders={orders} />}
            {page === "profile" && (
              <>
                <form
                  className="cd-box cd-flow"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void mutate(
                      {
                        action: "profile",
                        ...Object.fromEntries(new FormData(e.currentTarget)),
                      },
                      "Профиль сохранён",
                    );
                  }}
                >
                  <h2>Контакты и реквизиты</h2>
                  <div className="cd-fields">
                    <label>
                      Имя
                      <input
                        name="name"
                        defaultValue={me.name}
                        required
                        maxLength={120}
                      />
                    </label>
                    <label>
                      Электронная почта
                      <input value={me.email} readOnly />
                    </label>
                    <label>
                      Телефон
                      <input
                        type="tel"
                        name="phone"
                        maxLength={40}
                        defaultValue={me.phone || ""}
                      />
                    </label>
                    <label>
                      Организация
                      <input
                        name="company"
                        defaultValue={me.companyName || ""}
                        maxLength={150}
                      />
                    </label>
                    <label>
                      ИНН
                      <input
                        name="inn"
                        inputMode="numeric"
                        maxLength={12}
                        defaultValue={me.inn || ""}
                      />
                    </label>
                  </div>
                  <button className="cd-primary" disabled={busy}>
                    Сохранить
                  </button>
                </form>
                <article className="cd-box cd-flow">
                  <h2>Настройки</h2>
                  <a className="cd-link" href="/account/reset">
                    Сменить пароль через почту
                  </a>
                  <button className="cd-link" onClick={() => go("offers")}>
                    Маршруты и уведомления о ценах
                  </button>
                  <button className="cd-link" onClick={() => support(true)}>
                    Написать в поддержку
                  </button>
                </article>
              </>
            )}
          </>
        )}
      </main>
      <nav className="cd-bottom" aria-label="Быстрая навигация">
        {[nav[0], nav[1], nav[2], nav[5]].map((n) => buttonNav(n, true))}
        <button onClick={() => drawer(true)}>
          <Menu size={18} />
          Ещё
        </button>
      </nav>
      {help && (
        <SupportDialog email={me.email} onClose={() => support(false)} />
      )}
    </div>
  );
}

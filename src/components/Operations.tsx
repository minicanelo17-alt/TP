"use client";
import { useState, useEffect, type ReactNode } from "react";
import {
  Files,
  LockKeyhole,
  ChartNoAxesCombined,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import ConsentChecks from "./ConsentChecks";
import "./operations.css";

const rub = (n: number) => n.toLocaleString("ru-RU") + " ₽";
function Tool({
  initiallyOpen = false,
  title,
  hint,
  icon,
  children,
}: {
  initiallyOpen?: boolean;
  title: string;
  hint: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const [open, set] = useState(initiallyOpen);
  return (
    <div className="tp-tool">
      <button
        type="button"
        className="tp-launch"
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {icon}
        <span>
          <b>{title}</b>
          <small>{hint}</small>
        </span>
        <ChevronDown size={18} />
      </button>
      {open && <div className="tp-content">{children}</div>}
    </div>
  );
}
function usePanel<T>(mode: string) {
  const [data, set] = useState<T>(),
    [version, refresh] = useState(0),
    [busy, saving] = useState(false),
    [notice, say] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/operations?mode=" + mode, {
      signal: ctrl.signal,
      cache: "no-store",
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) => {
        if (!ctrl.signal.aborted) set(d);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          say("Не удалось обновить. Проверьте вход в кабинет.");
      });
    return () => ctrl.abort();
  }, [mode, version]);
  async function send(payload: object, success: string) {
    saving(true);
    say("");
    try {
      const res = await fetch("/api/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const r = await res.json();
      if (!res.ok) {
        say(r.error);
        refresh((v) => v + 1);
        return false;
      }
      say(success);
      refresh((v) => v + 1);
      return true;
    } catch {
      say("Проверьте соединение и обновите список.");
      return false;
    } finally {
      saving(false);
    }
  }
  const bar = (
    <div className="tp-line">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          say("");
          refresh((v) => v + 1);
        }}
      >
        <RefreshCw size={14} /> Обновить
      </button>
      <strong role="status">{notice || (!data ? "Загрузка…" : "")}</strong>
    </div>
  );
  return { data, send, busy, bar };
}

export function Prices({ initiallyOpen = false }: { initiallyOpen?: boolean }) {
  return (
    <Tool
      initiallyOpen={initiallyOpen}
        title="Цены на маршрутах"
      hint="Предложения на открытой бирже за 90 дней"
      icon={<ChartNoAxesCombined />}
    >
      <Market />
    </Tool>
  );
}
function Market() {
  const { data, bar } = usePanel<{
    rows: {
      a: string;
      b: string;
      capacity: string;
      n: number;
      median: number;
      low: number;
      high: number;
    }[];
  }>("prices");
  const [q, filter] = useState("");
  const rows = data?.rows.filter((r) =>
    (r.a + " " + r.b).includes(q.trim().toLowerCase().replaceAll("ё", "е")),
  );
  return (
    <>
      {bar}
      <p>
        Медиана и диапазон средних 50% предложений. Показываем до 200
        направлений, где есть хотя бы 5 цен от 3 компаний по 3 заявкам. Итоговые
        суммы сделок могут отличаться.
      </p>
      <input
        aria-label="Поиск цен по городу"
        placeholder="Город"
        value={q}
        onChange={(e) => filter(e.target.value)}
      />
      {rows?.length === 0 && (
        <p>Пока недостаточно предложений по этим направлениям.</p>
      )}
      {rows?.map((r) => (
        <div className="tp-record" key={[r.a, r.b, r.capacity].join("/")}>
          <div className="tp-line">
            <b style={{ textTransform: "capitalize" }}>
              {r.a} → {r.b}
            </b>
            <strong>{rub(r.median)}</strong>
          </div>
          <small>
            {r.capacity} пасс. · {r.n} предложений · {rub(r.low)} –{" "}
            {rub(r.high)}
          </small>
        </div>
      ))}
    </>
  );
}
export function Documents({ order, role }: { order: number; role: string }) {
  return (
    <Tool
      icon={<Files />}
      title="Согласование документов"
      hint="Файлы из чата · статус каждой версии"
    >
      <Reviews key={order} order={order} role={role} />
    </Tool>
  );
}
function Reviews({ order, role }: { order: number; role: string }) {
  const { data, bar, send, busy } = usePanel<{
    rows: {
      id: string;
      file_name: string;
      uploader_role: string;
      decision: string;
      note: string;
      decided_at: string;
    }[];
  }>("docs&order=" + order);
  return (
    <>
      {bar}
      <p>
        Прикрепите файл в чате. Другая сторона может согласовать его один раз
        или вернуть с замечанием. Исправления отправляйте новым файлом.
        Электронная подпись не используется.
      </p>
      {data?.rows.length === 0 && <p>Файлов в чате пока нет.</p>}
      {data?.rows.map((d) => (
        <div key={d.id} className="tp-record">
          <a href={"/api/orders/files/" + d.id}>{d.file_name}</a> ·{" "}
          {d.uploader_role === "carrier" ? "Перевозчик" : "Заказчик"}
          {d.decision ? (
            <p>
              <b>
                {d.decision === "approved" ? "Согласовано" : "На доработку"}
              </b>{" "}
              · {new Date(d.decided_at).toLocaleString("ru-RU")} {d.note}
            </p>
          ) : d.uploader_role === role ? (
            <p>Ожидает решения</p>
          ) : (
            <div className="tp-line">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (
                    confirm("Согласовать этот файл? Изменить решение нельзя.")
                  )
                    void send(
                      { action: "review", id: d.id, decision: "approved" },
                      "Согласовано",
                    );
                }}
              >
                Согласовать
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const note = prompt("Что нужно исправить? До 500 символов.");
                  if (note?.trim())
                    void send(
                      {
                        action: "review",
                        id: d.id,
                        decision: "revision",
                        note,
                      },
                      "Возвращено с замечанием",
                    );
                }}
              >
                Вернуть на доработку
              </button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
type Company = {
  id: number;
  company_name: string;
  cities: string[];
  children_allowed: boolean;
};
type Bid = {
  id: number;
  origin: string;
  destination: string;
  trip_date: string;
  trip_time: string;
  total: number;
  status: string;
  award_order: number;
  offers: {
    id: number;
    price: number;
    company: string;
    vehicle: string;
    comment: string;
    status: string;
  }[];
};
export function Invitations({ reload }: { reload: () => Promise<void> }) {
  return (
    <Tool
      title="Закрытые тендеры"
      icon={<LockKeyhole />}
      hint="Для организаций · пригласить перевозчиков и сравнить предложения"
    >
      <Invite reload={reload} />
    </Tool>
  );
}
function Invite({ reload }: { reload: () => Promise<void> }) {
  const { data, bar, send, busy } = usePanel<{
    companies: Company[];
    bids: Bid[];
  }>("bids");
  const [q, query] = useState(""),
    [chosen, choose] = useState<number[]>([]),
    [kids, setKids] = useState(false);
  return (
    <>
      {bar}
      {data?.bids.map((t) => (
        <div key={t.id} className="tp-record">
          <b>
            №{t.id} · {t.origin} → {t.destination}
          </b>
          <small>
            {t.trip_date} · {t.trip_time} МСК · приглашено {t.total} · откликов{" "}
            {t.offers.length}
          </small>
          {t.offers.map((f) => (
            <div key={f.id} className="tp-record">
              <div className="tp-line">
                <b>{f.company}</b>
                <strong>{rub(f.price)}</strong>
              </div>
              <p>
                {f.vehicle} · {f.comment}
              </p>
              {t.status === "open" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      confirm(
                        "Выбрать " +
                          f.company +
                          " за " +
                          rub(f.price) +
                          " и создать заявку?",
                      ) &&
                      (await send(
                        {
                          action: "award",
                          id: t.id,
                          offer: f.id,
                          price: f.price,
                          vehicle: f.vehicle,
                          comment: f.comment,
                        },
                        "Заявка создана. Дождитесь подтверждения перевозчика.",
                      ))
                    )
                      await reload().catch(() => location.reload());
                  }}
                >
                  Выбрать и создать заявку
                </button>
              ) : (
                f.status === "accepted" && <strong>Победитель</strong>
              )}
            </div>
          ))}
          {t.status === "open" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("Закрыть без победителя?"))
                  void send({ action: "close", id: t.id }, "Тендер закрыт");
              }}
            >
              Закрыть без выбора
            </button>
          ) : (
            <strong>
              {t.award_order ? "Создана заявка №" + t.award_order : "Закрыт"}
            </strong>
          )}
        </div>
      ))}
      {data &&
        (!data.companies.length ? (
          <p>В каталоге пока нет доступных проверенных компаний.</p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (
                await send(
                  {
                    ...Object.fromEntries(new FormData(form)),
                    action: "invite",
                    invited: chosen,
                    children: kids,
                  },
                  "Приглашения доступны на бирже выбранных компаний",
                )
              ) {
                form.reset();
                choose([]);
                query("");
                setKids(false);
              }
            }}
          >
            <h3>Новый закрытый тендер</h3>
            <div className="tp-grid">
              {[
                ["organization", "Организация"],
                ["contactName", "Как к вам обращаться"],
                ["phone", "Телефон", "tel"],
                ["origin", "Откуда"],
                ["destination", "Куда"],
                ["date", "Дата", "date"],
                ["time", "Время по Москве", "time"],
                ["passengers", "Пассажиров", "number"],
              ].map(([name, label, type]) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    type={type || "text"}
                    min={type === "number" ? 1 : undefined}
                    max={type === "number" ? 200 : undefined}
                    required
                    maxLength={name === "phone" ? 40 : 120}
                  />
                </label>
              ))}
            </div>
            <label>
              Условия поездки
              <input name="notes" maxLength={1000} />
            </label>
            <label>
              <input
                type="checkbox"
                checked={kids}
                onChange={(e) => {
                  setKids(e.target.checked);
                  choose([]);
                }}
              />{" "}
              Детская перевозка
            </label>
            <label>
              Кого пригласить · выбрано {chosen.length} из 50
              <input
                placeholder="Компания или город"
                value={q}
                onChange={(e) => query(e.target.value)}
              />
            </label>
            <div className="tp-companies">
              {data.companies
                .filter(
                  (c) =>
                    (!kids || c.children_allowed) &&
                    (chosen.includes(c.id) ||
                      (c.company_name + " " + c.cities.join(" "))
                        .toLowerCase()
                        .includes(q.trim().toLowerCase())),
                )
                .map((c) => (
                  <label key={c.id}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(c.id)}
                      disabled={!chosen.includes(c.id) && chosen.length >= 50}
                      onChange={(e) =>
                        choose(
                          e.target.checked
                            ? [...chosen, c.id]
                            : chosen.filter((x) => x !== c.id),
                        )
                      }
                    />{" "}
                    {c.company_name} · {c.cities.join(", ")}
                  </label>
                ))}
            </div>
            <ConsentChecks publication="Разрешаю показать маршрут, условия и контакты приглашённым перевозчикам." />
            <button disabled={busy || !chosen.length}>
              Пригласить · {chosen.length}
            </button>
          </form>
        ))}
    </>
  );
}

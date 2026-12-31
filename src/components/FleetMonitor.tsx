"use client";
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type FormEvent,
} from "react";
import dynamic from "next/dynamic";
import {
  Check,
  ArrowRight,
  Orbit,
  Gauge,
  Radar,
  Navigation,
  CodeXml,
  Blocks,
  Satellite,
  RefreshCw,
  Radio,
  MapPin,
  BusFront,
  Copy,
  AlertTriangle,
} from "lucide-react";
import "./fleet-monitor.css";
import { systems, systemName } from "@/lib/fleet-systems";
const FleetMap = dynamic(() => import("./FleetMap"), {
  ssr: false,
  loading: () => <p>Загрузка карты…</p>,
});
type Role = "owner" | "carrier" | "customer";
type Source = {
  provider: string | null;
  help_at: string | null;
  help_note: string | null;
  help_reply: string | null;
  carrier: string;
  company: string;
  connected: boolean;
  blocked: boolean;
  devices: number;
  online: number;
  last: string | null;
};
type Vehicle = {
  id: string;
  model: string;
  seats: number;
  external_id: string | null;
  last_fix: string | null;
  view_until: string | null;
  view_lat: number | null;
  view_lon: number | null;
};
type Order = {
  id: number;
  origin: string;
  destination: string;
  passengers: number;
  trip_date: string;
  trip_time: string;
  linked: boolean;
};
type Run = {
  position?: { lat: number; lon: number } | null;
  dispatch: boolean;
  trip_date: string;
  trip_time: string;
  plate?: string;
  seats?: number;
  year?: number;
  passengers: number;
  id: number;
  order_id: number;
  model: string;
  carrier: string;
  carrier_name: string;
  vehicle: string;
  origin: string;
  destination: string;
  pickup: string;
  stage: string;
  started: string;
  ended: string | null;
  expires: string;
  fix: string | null;
  lat: number | null;
  lon: number | null;
  eta: string | null;
  events: { stage: string; at: string; minutes: number }[];
};
type Snapshot = {
  sources?: Source[];
  vehicles?: Vehicle[];
  orders?: Order[];
  runs: Run[];
  now: number;
};
type Act = (body: Record<string, unknown>, message: string) => Promise<boolean>;
const stamp = (s: string | null, day = false) =>
  s
    ? new Date(s).toLocaleString("ru-RU", {
        timeZone: "Europe/Moscow",
        hour: "2-digit",
        minute: "2-digit",
        ...(day ? { day: "2-digit", month: "2-digit" } : { second: "2-digit" }),
      })
    : "Нет данных";
const num = (id: number) => "TP-" + String(id).padStart(4, "0");
const fresh = (s: string | null, now: number) =>
  !!s && now - Date.parse(s) < 90000;
const vehicleName = (v: Vehicle) =>
  v.model + " · " + v.seats + " мест · " + v.id.slice(0, 6);
function SetupHelp({
  source,
  act,
  owner = false,
}: {
  source: Source;
  act: Act;
  owner?: boolean;
}) {
  const [note, setNote] = useState("");
  const pending = !!source.help_at && !source.help_reply;
  if (owner && !source.help_at) return null;
  return (
    <div className="fp-help">
      {source.help_at && (
        <>
          <strong>
            {pending ? "Заявка на подключение" : "Ответ по подключению"} ·{" "}
            {stamp(source.help_at, true)} МСК
          </strong>
          <p>
            {source.help_note || "Нужна помощь в настройке передачи координат."}
          </p>
          {source.help_reply && (
            <p>
              <b>TransPort</b> · {source.help_reply}
            </p>
          )}
          {!owner && (
            <button
              type="button"
              onClick={() =>
                void act(
                  {
                    action: "withdraw",
                    provider: source.provider,
                    at: source.help_at,
                  },
                  "Заявка закрыта",
                )
              }
            >
              {pending ? "Отозвать заявку" : "Закрыть обращение"}
            </button>
          )}
        </>
      )}
      {!source.blocked && (owner ? pending : !source.help_at) && (
        <details open={owner}>
          <summary>
            {owner ? "Ответить перевозчику" : "Нужна помощь TransPort?"}
          </summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await act(
                  {
                    action: owner ? "reply" : "help",
                    carrier: source.carrier,
                    provider: source.provider,
                    at: source.help_at,
                    note,
                  },
                  owner
                    ? "Ответ сохранён в кабинете перевозчика"
                    : "Заявка передана владельцу TransPort",
                )
              )
                setNote("");
            }}
          >
            <label>
              {owner ? "Рекомендации для парка" : "Что нужно настроить?"}
              <textarea
                value={note}
                maxLength={500}
                required={owner}
                placeholder={
                  owner
                    ? "Опишите следующий шаг"
                    : "Укажите версию программы и что ответил поставщик"
                }
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <small>
              Не указывайте пароли и ключи.{" "}
              {owner
                ? "Ответ будет виден в кабинете парка."
                : "Владелец площадки увидит название системы и ваш вопрос. Ответ появится здесь."}
            </small>
            <button type="submit">
              {owner ? "Отправить ответ" : "Запросить помощь"}
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
const providerIcons = [
  Satellite,
  Radio,
  Orbit,
  Gauge,
  Radar,
  Navigation,
  CodeXml,
  Blocks,
];
function Connection({
  source,
  vehicles,
  token,
  act,
  hide,
  now,
  reload,
}: {
  source?: Source;
  vehicles: Vehicle[];
  token: string;
  act: Act;
  hide: () => void;
  now: number;
  reload: () => Promise<void>;
}) {
  const [page, setPage] = useState<number | null>(null);
  const [copied, setCopied] = useState("");
  const [checked, check] = useState(false);
  const current = systems.find((s) => s.id === source?.provider);
  const step = page ?? (source?.connected ? 2 : current ? 1 : 0);
  const direct = current?.id === "traccar" || current?.id === "json";
  const url =
    typeof location === "undefined"
      ? ""
      : location.origin + "/api/fleet/positions";
  const local = !url.startsWith("https://");
  const idName =
    current?.id === "traccar"
      ? "uniqueId устройства"
      : "ID в пакете (deviceId)";
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("Скопировано");
    } catch {
      setCopied("Выделите текст и скопируйте вручную");
    }
  };
  const go = (i: number) => {
    setPage(i);
    setCopied("");
    check(false);
  };
  const online = vehicles.filter((v) => fresh(v.last_fix, now)).length;
  const bound = vehicles.filter((v) => v.external_id).length;
  const technical =
    current?.id === "traccar"
      ? [
          "forward.type = json",
          "forward.url = " + url,
          "forward.header = Authorization: Bearer <ключ TransPort>",
        ].join("\n")
      : [
          "POST " + url,
          "Authorization: Bearer <ключ TransPort>",
          "Content-Type: application/json",
          "",
          JSON.stringify(
            {
              deviceId: "BUS-01",
              latitude: 55.75,
              longitude: 37.61,
              fixTime: "YYYY-MM-DDTHH:mm:ssZ",
            },
            null,
            2,
          ),
        ].join("\n");
  const letter = [
    "Здравствуйте! Нужно подключить выбранные автобусы к TransPort. Система — " +
      current?.name +
      ".",
    current?.question,
    "Поддерживается ли HTTPS POST с заголовком Authorization: Bearer и полями deviceId, latitude, longitude, fixTime (UTC)? Какие условия и стоимость? Если формат недоступен, прошу прислать документацию и обезличенный пример.",
    local ? "Адрес приёмника передам отдельно." : "Адрес приёмника " + url,
  ].join("\n");
  if (source?.blocked)
    return (
      <p role="alert" className="fm-warn">
        Мониторинг приостановлен владельцем TransPort. Обратитесь в поддержку.
      </p>
    );
  return (
    <div className="fm-card fp">
      <div className="fp-title">
        <h3>
          <Radio size={19} />{" "}
          {step === 0
            ? "Выберите систему мониторинга"
            : current?.name || "Подключение автопарка"}
        </h3>
        <span className={online ? "fm-live" : "fp-badge"}>
          {online
            ? "На связи · " + online
            : source?.connected
              ? "Ключ выпущен · нет сигнала"
              : source?.help_at && !source.help_reply
                ? "Ждём ответа"
                : "Настройка"}
        </span>
      </div>
      <nav className="fp-steps" aria-label="Шаги подключения">
        {["Система", "Передача данных", "Машины и сигнал"].map((s, i) => (
          <button
            key={s}
            type="button"
            disabled={
              (i === 1 && !current) ||
              (i === 2 && !current && !source?.connected)
            }
            aria-current={step === i ? "step" : undefined}
            onClick={() => go(i)}
          >
            <span>
              {(i === 0 && current) ||
              (i === 1 && source?.connected) ||
              (i === 2 && online > 0) ? (
                <Check size={14} />
              ) : (
                i + 1
              )}
            </span>
            {s}
          </button>
        ))}
      </nav>
      {step === 0 && (
        <>
          <p>
            Какую программу вы открываете, чтобы видеть автобусы на карте?
            Выберите её, и мы покажем порядок подключения.
          </p>
          {source?.connected && current && (
            <p className="fm-warn">
              Для смены программы сначала отключите прежний источник на шаге
              «Передача данных». Это остановит показы парка.
            </p>
          )}
          <div className="fp-grid">
            {systems.map((s, i) => {
              const Icon = providerIcons[i];
              const ready = s.id === "traccar" || s.id === "json";
              return (
                <button
                  type="button"
                  key={s.id}
                  className="fp-choice"
                  aria-pressed={s.id === current?.id}
                  disabled={
                    !!current && current.id !== s.id && source?.connected
                  }
                  onClick={async () => {
                    if (s.id !== current?.id) {
                      if (
                        source?.help_at &&
                        !confirm(
                          "При смене системы текущее обращение закроется. Продолжить?",
                        )
                      )
                        return;
                      if (
                        !(await act(
                          { action: "setup", provider: s.id },
                          "Система сохранена · " + s.name,
                        ))
                      )
                        return;
                    }
                    go(1);
                  }}
                >
                  <span className="fp-icon">
                    <Icon size={21} />
                  </span>
                  <strong>{s.name}</strong>
                  <small>{s.hint}</small>
                  <span className={ready ? "fp-ready" : ""}>
                    {ready ? "Самостоятельно" : "Через поставщика"}{" "}
                    <ArrowRight size={13} />
                  </span>
                </button>
              );
            })}
          </div>
          <small>
            Нет системы мониторинга? Назначайте машины и обновляйте статусы
            рейсов вручную ниже.
          </small>
        </>
      )}
      {step === 1 && current && (
        <>
          <div className="fp-guide">
            <div>
              <b>
                {direct
                  ? "Настройка отправки"
                  : "Сначала уточните способ передачи"}
              </b>
              <p>{current.task}</p>
              {!direct && (
                <>
                  <p>
                    Прямое подключение по логину пока недоступно. Для других
                    протоколов нужен адаптер.
                  </p>
                  <details>
                    <summary>Готовый запрос поставщику</summary>
                    <code>{letter}</code>
                    <button type="button" onClick={() => void copy(letter)}>
                      <Copy size={14} />
                      Скопировать запрос
                    </button>
                  </details>
                </>
              )}
              {current.id === "gsystem" && (
                <a
                  href="https://www.glonassystem.ru/client/monitoring"
                  target="_blank"
                  rel="noreferrer"
                >
                  Открыть ГЛОНАССИСТЕМУ ↗
                </a>
              )}
              {current.id === "traccar" && (
                <a
                  href="https://www.traccar.org/forward/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Документация Traccar ↗
                </a>
              )}
            </div>
            <div>
              <b>
                {direct
                  ? "Параметры подключения"
                  : "Если оператор поддерживает HTTPS / JSON"}
              </b>
              <code>{url}</code>
              <button type="button" onClick={() => void copy(url)}>
                <Copy size={14} />
                Адрес приёмника
              </button>
              {local && (
                <small>
                  Локальный адрес. Для внешнего источника откройте
                  опубликованный сайт по HTTPS.
                </small>
              )}
              <details open={direct}>
                <summary>
                  {current.id === "traccar"
                    ? "Параметры Traccar"
                    : "Формат пакета"}
                </summary>
                <code>{technical}</code>
                <small>
                  Подставьте ключ вместо текста в скобках. Отправляйте только
                  разрешённые машины. Используйте фактическое время измерения.
                  Данные старше 90 секунд пропускаются.
                </small>
              </details>
            </div>
          </div>
          {source && <SetupHelp source={source} act={act} />}
          <p>
            Ключ TransPort вводится в настройках отправителя. Не сообщайте его в
            чате или заявке.
          </p>
          <div className="fm-row">
            <button
              type="button"
              className="fm-main"
              onClick={() => {
                if (
                  !source?.connected ||
                  confirm(
                    "Старый ключ перестанет работать, показ всех рейсов остановится. Заменить ключ?",
                  )
                )
                  void act(
                    { action: "key" },
                    "Ключ создан. Сохраните его сейчас.",
                  );
              }}
            >
              {source?.connected ? "Заменить ключ" : "Создать ключ подключения"}
            </button>
            {source?.connected && (
              <button
                type="button"
                onClick={() => {
                  if (confirm("Отключить весь парк и остановить трансляции?"))
                    void act({ action: "disconnect" }, "Источник отключён");
                }}
              >
                Отключить парк
              </button>
            )}
          </div>
          {token && (
            <div className="fm-warn">
              <b>Ключ показан один раз. Не передавайте его заказчикам.</b>
              <code>{token}</code>
              <div className="fm-row">
                <button type="button" onClick={() => void copy(token)}>
                  <Copy size={14} /> Копировать ключ
                </button>
                <button type="button" onClick={hide}>
                  Скрыть ключ
                </button>
              </div>
            </div>
          )}

          <div className="fp-next">
            <button type="button" onClick={() => go(0)}>
              К выбору системы
            </button>
            <button type="button" className="fm-main" onClick={() => go(2)}>
              К машинам <ArrowRight size={15} />
            </button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          {!current && (
            <button type="button" onClick={() => go(0)}>
              Указать систему для текущего подключения
            </button>
          )}
          {!source?.connected && (
            <p className="fm-warn">
              Сначала можно сохранить ID. Для приёма сигнала выпустите ключ на
              шаге «Передача данных».
            </p>
          )}
          {source?.help_at && <SetupHelp source={source} act={act} />}
          <p>
            {current?.id === "traccar"
              ? "Скопируйте уникальный идентификатор из карточки устройства Traccar."
              : "Введите ID, который поставщик передаёт в поле deviceId. Сохраните ведущие нули."}{" "}
            Сверьте машину и сохраните привязку. Для карты выберите «Смотреть ТС
            без заказа».
          </p>
          <div className="fm-row">
            <button
              type="button"
              className="fm-main"
              onClick={async () => {
                await reload();
                check(true);
              }}
            >
              <RefreshCw size={14} />
              Проверить сигнал
            </button>
            <b>
              На связи {online} из {bound} привязанных
            </b>
          </div>
          {checked && (
            <p role="status">
              {!bound
                ? "Пока нет привязок. Сохраните ID машины."
                : online === bound
                  ? "Все привязанные машины передали свежие координаты."
                  : !source?.connected
                    ? "Ещё нет ключа приёма."
                    : "Проверьте ID, адрес, ключ и время измерения у машин без сигнала. Приём обновляется каждые 15 секунд."}
            </p>
          )}
          <h3>
            <BusFront size={18} /> Машины и датчики
          </h3>
          {!vehicles.length && (
            <p>
              Сначала заполните профиль перевозчика и добавьте автобус в «Мой
              автопарк».
            </p>
          )}
          {vehicles.map((v) => (
            <form
              className="fm-line"
              key={v.id + v.external_id}
              onSubmit={(e) => {
                e.preventDefault();
                const external = String(
                  new FormData(e.currentTarget).get("external") || "",
                ).trim();
                if (external || confirm("Удалить привязку датчика?"))
                  void act(
                    { action: "bind", vehicle: v.id, external },
                    external ? "Датчик привязан" : "Привязка снята",
                  );
              }}
            >
              <div>
                <b>{vehicleName(v)}</b>
                <small>
                  {!v.external_id
                    ? "Датчик не привязан"
                    : fresh(v.last_fix, now)
                      ? "● На связи · " + stamp(v.last_fix)
                      : v.last_fix
                        ? "Последний сигнал · " + stamp(v.last_fix, true)
                        : "Ждём первый сигнал"}
                </small>
              </div>
              <label>
                {idName}
                <input
                  name="external"
                  defaultValue={v.external_id || ""}
                  maxLength={120}
                  placeholder="BUS-01"
                />
              </label>
              <button type="submit">Сохранить</button>
              {v.external_id &&
                source?.connected &&
                (v.view_until && Date.parse(v.view_until) > now ? (
                  <div>
                    <small>
                      Личный просмотр до {stamp(v.view_until, true)} МСК
                    </small>
                    <button
                      type="button"
                      onClick={() =>
                        void act(
                          { action: "hide", vehicle: v.id },
                          "Личный просмотр выключен",
                        )
                      }
                    >
                      Выключить просмотр
                    </button>
                  </div>
                ) : (
                  <details style={{ flexBasis: "100%" }}>
                    <summary>Смотреть ТС без заказа</summary>
                    <p>
                      Точка будет доступна только вашему парку после нового
                      сигнала. Показ заказчику включается отдельно.
                    </p>
                    <div className="fm-row">
                      {[1, 4, 8].map((hours) => (
                        <button
                          key={hours}
                          type="button"
                          onClick={() => {
                            if (
                              confirm(
                                "Подтверждаю право просматривать местоположение машины " +
                                  vehicleName(v) +
                                  " в течение " +
                                  hours +
                                  " ч. Включить?",
                              )
                            )
                              void act(
                                {
                                  action: "view",
                                  vehicle: v.id,
                                  external: v.external_id,
                                  authorized: true,
                                  hours,
                                },
                                "Просмотр включён. Ждём новую точку от датчика.",
                              );
                          }}
                        >
                          На {hours} ч
                        </button>
                      ))}
                    </div>
                  </details>
                ))}
              {v.external_id && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm("Отвязать датчик?"))
                      void act(
                        { action: "bind", vehicle: v.id, external: "" },
                        "Датчик отвязан",
                      );
                  }}
                >
                  Отвязать
                </button>
              )}
            </form>
          ))}
        </>
      )}
      {copied && <small role="status">{copied}</small>}
    </div>
  );
}
function Assign({
  orders,
  vehicles,
  act,
  replace,
}: {
  orders: Order[];
  vehicles: Vehicle[];
  act: Act;
  replace?: Run;
}) {
  const [choice, select] = useState(0);
  const order = orders.find((o) => o.id === choice) || orders[0];
  if (!order || !vehicles.length)
    return (
      <p>
        {!order
          ? "Свободных подтверждённых заказов нет. Рейс можно открыть после согласования сделки с зарегистрированным заказчиком."
          : "Нет свободного автобуса. Добавьте машину или завершите текущий показ."}
      </p>
    );
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (
      await act(
        {
          action: "start",
          order: order.id,
          vehicle: data.get("vehicle"),
          hours: Number(data.get("hours")),
          pickup: data.get("pickup"),
          dispatch: data.has("dispatch"),
          plate: data.get("plate"),
          authorized: data.get("ok") === "on",
          run: replace?.id,
        },
        replace ? "Автобус заменён" : "Показ начат",
      )
    )
      form.reset();
  };
  return (
    <form key={order.id} onSubmit={submit}>
      {!replace && (
        <label>
          Заказ
          <select
            value={order.id}
            onChange={(e) => select(Number(e.target.value))}
          >
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {num(o.id)} · {o.origin} → {o.destination} · {o.trip_date}{" "}
                {o.trip_time}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="fm-line">
        <label>
          Автобус · нужно {order.passengers} мест
          <select name="vehicle" required defaultValue="">
            <option value="" disabled>
              Выберите машину
            </option>
            {vehicles.map((v) => (
              <option
                key={v.id}
                value={v.id}
                disabled={v.seats < order.passengers}
              >
                {vehicleName(v)} · {v.external_id || "ручной режим"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Место встречи
          <input
            name="pickup"
            required
            maxLength={150}
            defaultValue={replace?.pickup || order.origin}
          />
        </label>
        <label>
          Показывать
          <select name="hours" defaultValue="4">
            {[1, 2, 4, 6, 8, 12, 24].map((n) => (
              <option value={n} key={n}>
                {n} ч
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>
        Начало — за час до подачи или в течение суток после неё по Москве. Без
        датчика доступны только ручные статусы.
      </small>
      <label className="fm-check">
        <input type="checkbox" name="dispatch" />
        Разрешаю владельцу TransPort видеть координаты этого рейса до конца
        показа.
      </label>
      <label>
        Госномер для сверки при посадке
        <input name="plate" placeholder="А123ВС178" maxLength={15} />
      </label>
      <label className="fm-check">
        <input required type="checkbox" name="ok" />
        Проверил машину и право передавать её местоположение заказчику на время
        рейса.
      </label>
      <button type="submit" className="fm-main">
        {replace ? "Подтвердить замену" : "Начать показ заказчику"}
      </button>
    </form>
  );
}
function Stage({ r, act }: { r: Run; act: Act }) {
  return (
    <form
      className="fm-line"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        void act(
          {
            action: "stage",
            run: r.id,
            stage: data.get("stage"),
            minutes: Number(data.get("minutes")),
          },
          "Статус передан заказчику",
        );
      }}
    >
      <label>
        Статус
        <select name="stage" defaultValue={r.stage}>
          {["Подача", "На месте", "Посадка открыта", "В пути", "Задержка"].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
      </label>
      <label>
        До подачи, мин
        <input
          type="number"
          min="0"
          max="720"
          name="minutes"
          placeholder="Убрать прогноз"
        />
      </label>
      <button className="fm-main" type="submit">
        Сообщить заказчику
      </button>
    </form>
  );
}
export default function FleetMonitor({
  role,
  order,
}: {
  role: Role;
  order?: number;
}) {
  const owner = role === "owner",
    carrier = role === "carrier",
    client = role === "customer";
  const [data, setData] = useState<Snapshot>();
  const [msg, setMsg] = useState(""),
    [fault, setFault] = useState(""),
    [token, setToken] = useState("");
  const [busy, setBusy] = useState(false),
    [clock, tick] = useState(Date.now);
  const [mapOpen, showMap] = useState(false);
  const seq = useRef(0);
  const [offset, setOffset] = useState(0);
  const url = "/api/fleet?role=" + role + (order ? "&order=" + order : "");
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const res = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        if (n !== seq.current) return;
        setFault(
          res.status === 404
            ? "На сервере отсутствует модуль мониторинга (/api/fleet). Попросите владельца обновить сайт."
            : res.status === 403
              ? "Сеанс завершён или открыт другой кабинет. Войдите заново."
              : "Сервис мониторинга временно недоступен. Код " +
                res.status +
                ". Попробуйте обновить данные.",
        );
        setData(undefined);
        setToken("");
        return;
      }
      const snapshot: Snapshot = await res.json();
      if (n !== seq.current) return;
      setOffset(snapshot.now - Date.now());
      setData(snapshot);
      tick(Date.now());
      setFault("");
    } catch {
      if (n === seq.current) {
        setFault(
          "Нет связи с мониторингом. Проверьте подключение и вход в кабинет.",
        );
        setData(undefined);
        setToken("");
      }
    }
  }, [url]);
  useEffect(() => {
    const initial = window.setTimeout(load, 0);
    const reload = () => {
      if (!document.hidden) {
        tick(Date.now());
        void load();
      } else showMap(false);
    };
    const timer = setInterval(reload, 15000);
    const refresh = setInterval(() => tick(Date.now()), 5000);
    document.addEventListener("visibilitychange", reload);
    return () => {
      clearTimeout(initial);
      seq.current += 1;
      clearInterval(timer);
      clearInterval(refresh);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [load]);
  const act: Act = async (body, message) => {
    if (busy) return false;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      if (!res.ok) {
        setMsg(result.error || "Ошибка сохранения");
        return false;
      }
      if (body.action === "disconnect" || body.action === "key")
        setToken(result.token || "");
      setMsg(message);
      await load();
      return true;
    } catch {
      setMsg("Проверьте соединение и обновите данные.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const now = clock + offset;
  const active = (data?.runs || []).filter(
    (r) => !r.ended && Date.parse(r.expires) > now,
  );
  const past = (data?.runs || []).filter((r) => r.ended);
  const free = (data?.vehicles || []).filter(
    (v) => !active.some((r) => r.vehicle === v.id),
  );
  const orders = (data?.orders || []).filter(
    (o) => o.linked && !active.some((r) => r.order_id === o.id),
  );
  const sources = data?.sources || [];
  const online = active.filter((r) => fresh(r.fix, now));
  const points = online
    .map((r) => ({ ...r, ...r.position }))
    .flatMap((r) =>
      typeof r.lat === "number" && typeof r.lon === "number"
        ? [{ ...r, lat: r.lat, lon: r.lon }]
        : [],
    );
  const privateFleet = carrier
    ? (data?.vehicles || []).filter(
        (v) => v.view_until && Date.parse(v.view_until) > now,
      )
    : [];
  const privatePoints = privateFleet.flatMap((v, i) =>
    fresh(v.last_fix, now) &&
    typeof v.view_lat === "number" &&
    typeof v.view_lon === "number" &&
    !online.some((r) => r.vehicle === v.id)
      ? [
          {
            id: -1 - i,
            lat: v.view_lat,
            lon: v.view_lon,
            model: v.model + " · " + v.external_id,
            order_id: null,
          },
        ]
      : [],
  );
  const [focus, setFocus] = useState(0);
  const warnings = active.flatMap((r) => {
    const plan = Date.parse(
      r.trip_date + "T" + r.trip_time.slice(0, 5) + ":00+03:00",
    );
    const message =
      r.stage === "Задержка"
        ? "Диспетчер сообщил о задержке"
        : r.stage !== "Подача"
          ? ""
          : now > plan + 60000
            ? "Подача не подтверждена · прошло " +
              Math.floor((now - plan) / 60000) +
              " мин"
            : r.eta && Date.parse(r.eta) > plan + 60000
              ? "Ожидается опоздание на " +
                Math.ceil((Date.parse(r.eta) - plan) / 60000) +
                " мин"
              : "";
    return message
      ? [{ id: r.id, text: num(r.order_id) + " · " + message }]
      : [];
  });
  const allMarkers = [...points, ...privatePoints];
  const markers = points.some((p) => p.id === focus)
    ? points.filter((p) => p.id === focus)
    : allMarkers;
  const blocked = carrier && sources[0]?.blocked;
  const status = (r: Run) =>
    fresh(r.fix, now) ? "На связи" : r.fix ? "Сигнал устарел" : "Без координат";
  return (
    <section
      className={"fm-root fm-" + role}
      id={
        owner
          ? "owner-monitoring"
          : carrier
            ? "fleet-monitoring"
            : "order-monitoring"
      }
    >
      <div className="fm-head">
        <div>
          <small>
            <Satellite size={15} /> TRANSPORT　/　ГЛОНАСС · GPS
          </small>
          <h2>
            {client
              ? "Где мой автобус?"
              : owner
                ? "Мониторинг рейсов"
                : "Рейсы и датчики"}
          </h2>
        </div>
        <button
          type="button"
          aria-label="Обновить мониторинг"
          title="Обновить"
          onClick={() => void load()}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {fault && (
        <p className="fm-warn" role="alert">
          {fault}
        </p>
      )}
      {!data && !fault && <p>Загружаем рейсы…</p>}
      {data && (
        <fieldset disabled={busy}>
          {!client && (
            <div className="fm-stats">
              {[
                [
                  owner ? "Парков" : "Машин",
                  owner ? sources.length : data.vehicles?.length,
                ],
                ["В рейсе", active.length],
                [
                  "На связи",
                  carrier ? (sources[0]?.online ?? 0) : online.length,
                ],
                [
                  "Без сигнала",
                  carrier
                    ? (sources[0]?.devices ?? 0) - (sources[0]?.online ?? 0)
                    : active.length - online.length,
                ],
              ].map(([label, val]) => (
                <div key={label}>
                  <strong>{val}</strong>
                  {label}
                </div>
              ))}
            </div>
          )}
          {warnings.length > 0 && (
            <div className="fm-note" role="alert">
              {warnings.map((w) => (
                <div key={w.id}>{w.text}</div>
              ))}
            </div>
          )}
          {msg && (
            <div role="status" className="fm-note">
              {msg}
              <button
                type="button"
                aria-label="Скрыть сообщение"
                onClick={() => setMsg("")}
              >
                ×
              </button>
            </div>
          )}
          {!client && (
            <small>
              Московское время · Обновление каждые 15 секунд ·{" "}
              {stamp(new Date(data.now).toISOString())}
            </small>
          )}
          {carrier && (
            <Connection
              reload={load}
              source={sources[0]}
              vehicles={data.vehicles || []}
              token={token}
              hide={() => setToken("")}
              act={act}
              now={now}
            />
          )}
          {carrier && !blocked && (
            <details
              className="fm-card"
              open={!!orders.length && !!free.length && !active.length}
            >
              <summary>Назначить автобус на заказ</summary>
              <Assign orders={orders} vehicles={free} act={act} />
            </details>
          )}
          {!!privateFleet.length && (
            <div className="fm-card">
              <b>Личный просмотр · {privateFleet.length} ТС</b>
              <p>
                Без заказа координаты видны только вашему парку. Для остановки
                нажмите «Выключить просмотр» у машины.
              </p>
              {privateFleet.map((v) => (
                <small key={v.id}>
                  {v.model} · {v.external_id} ·{" "}
                  {v.view_lat !== null && fresh(v.last_fix, now)
                    ? "Получена точка в " + stamp(v.last_fix)
                    : "Ожидаем свежие координаты"}
                </small>
              ))}
            </div>
          )}
          {!client && (
            <div className="fm-row">
              <b>
                Диспетчерская карта · {points.length} из {active.length} рейсов
              </b>
              {points.length > 0 && (
                <select
                  aria-label="Рейс на карте"
                  value={points.some((p) => p.id === focus) ? focus : 0}
                  onChange={(e) => setFocus(Number(e.target.value))}
                >
                  <option value={0}>Все доступные машины</option>
                  {points.map((p) => (
                    <option key={p.id} value={p.id}>
                      {num(p.order_id)} · {p.model}
                    </option>
                  ))}
                </select>
              )}
              <small>
                {owner
                  ? "Только с разрешения перевозчика и свежим сигналом."
                  : "На карте видны рейсы со свежим сигналом и машины личного просмотра."}
              </small>
            </div>
          )}
          {markers.length > 0 &&
            (mapOpen ? (
              <FleetMap points={markers} />
            ) : (
              <div className="fm-card">
                <button
                  className="fm-main"
                  type="button"
                  onClick={() => showMap(true)}
                >
                  <MapPin size={16} />
                  Показать на карте · {markers.length}
                </button>
                <small>
                  При открытии карты загружаются участки местности с
                  картографического сервиса OpenStreetMap.
                </small>
              </div>
            ))}
          {client && !active.length && (
            <p>
              {past.length
                ? "Показ завершён. Текущее положение автобуса скрыто."
                : "Перевозчик ещё не начал показ рейса. После назначения здесь появятся машина, место встречи и статус подачи."}
            </p>
          )}
          {!client &&
            active.some(
              (r) => r.stage === "Задержка" || (r.fix && !fresh(r.fix, now)),
            ) && (
              <div className="fm-warn" role="alert">
                Требуют внимания ·{" "}
                {active
                  .filter(
                    (r) =>
                      r.stage === "Задержка" || (r.fix && !fresh(r.fix, now)),
                  )
                  .map((r) => num(r.order_id))
                  .join(", ")}
              </div>
            )}
          {!client && !active.length && (
            <p>
              Сейчас нет активных рейсов.{" "}
              {owner
                ? "После подключения парков здесь появятся статусы и сбои связи."
                : "Можно смотреть свой автопарк без заказа или назначить машину на рейс."}
            </p>
          )}
          {active.map((r) => (
            <article className="fm-card" key={r.id} aria-live="polite">
              <div className="fm-row">
                <b>
                  {num(r.order_id)} · {r.model}
                </b>
                <span className={fresh(r.fix, now) ? "fm-live" : "fm-off"}>
                  {status(r)}
                </span>
              </div>
              <small>
                Подача · {r.trip_date} в {r.trip_time} МСК
              </small>
              {carrier && (
                <label className="fm-check">
                  <input
                    type="checkbox"
                    checked={r.dispatch}
                    disabled={busy}
                    onChange={(e) =>
                      void act(
                        {
                          action: "dispatch",
                          run: r.id,
                          enabled: e.target.checked,
                        },
                        "Доступ к карте обновлён",
                      )
                    }
                  />
                  Показывать координаты владельцу TransPort
                </label>
              )}
              {!owner && (
                <details>
                  <summary>
                    Сверить автобус · {r.plate || "номер не указан"}
                  </summary>
                  <p>
                    {r.model} · {r.year || "год не указан"} · мест{" "}
                    {r.seats ?? "—"} · пассажиров {r.passengers}
                  </p>
                  <b>
                    {!r.seats
                      ? "Нет данных о вместимости"
                      : r.seats >= r.passengers
                        ? "Мест достаточно"
                        : "Недостаточно мест"}
                  </b>
                  <p>
                    Данные перевозчика. Сверьте номер и модель при посадке.
                    Проверка по госреестрам не выполняется.
                  </p>
                </details>
              )}
              {owner ? (
                <p>{r.carrier_name}</p>
              ) : (
                <>
                  <p>
                    {r.origin} → {r.destination}
                  </p>
                  <div className="fm-row">
                    <MapPin size={16} />
                    <b>{r.pickup}</b>
                  </div>
                </>
              )}
              <div className={r.stage === "Задержка" ? "fm-warn" : "fm-stage"}>
                {r.stage === "Задержка" && <AlertTriangle size={17} />}{" "}
                {r.stage}
                {r.eta && Date.parse(r.eta) > now
                  ? " · Подача к " +
                    stamp(r.eta).slice(0, 5) +
                    " по оценке диспетчера"
                  : ""}
              </div>
              <small>
                {r.fix
                  ? "Последний сигнал " + stamp(r.fix, true)
                  : "Нет данных датчика. Статус указывает перевозчик."}{" "}
                · Показ до {stamp(r.expires, true)} МСК
              </small>
              {carrier && (
                <>
                  <Stage key={r.events.length} r={r} act={act} />
                  <details>
                    <summary>Заменить автобус</summary>
                    <Assign
                      orders={(data.orders || []).filter(
                        (o) => o.id === r.order_id,
                      )}
                      vehicles={free}
                      act={act}
                      replace={r}
                    />
                  </details>
                </>
              )}
              {!!r.events.length && (
                <details>
                  <summary>Журнал рейса · {r.events.length}</summary>
                  {r.events.map((e) => (
                    <p key={e.at}>
                      {stamp(e.at)} · {e.stage}
                      {e.minutes ? " · до подачи " + e.minutes + " мин" : ""}
                    </p>
                  ))}
                </details>
              )}
              {!client && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        "Закрыть показ для заказчика? Статус самой сделки останется прежним.",
                      )
                    )
                      void act(
                        { action: "stop", run: r.id, carrier: r.carrier },
                        "Показ завершён",
                      );
                  }}
                >
                  Остановить показ
                </button>
              )}
            </article>
          ))}
          {owner && (
            <div className="fm-card">
              <h3>
                <Radio size={18} /> Источники данных · Заявок без ответа{" "}
                {sources.filter((s) => s.help_at && !s.help_reply).length}
              </h3>
              <p>
                Владелец видит состояние связи без точных координат. Блокировка
                отзывает ключ и завершает показы всего парка.
              </p>
              {sources.map((s) => (
                <div key={s.carrier} className="fm-line">
                  <div>
                    <b>
                      {s.company} · {systemName(s.provider)}
                    </b>
                    <SetupHelp source={s} act={act} owner />
                    <small>
                      {s.blocked
                        ? "Заблокирован"
                        : s.connected
                          ? "Ключ выпущен"
                          : "Нет ключа"}{" "}
                      · {s.online} из {s.devices} на связи · Последний сигнал{" "}
                      {stamp(s.last, true)}
                    </small>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          s.blocked
                            ? "Разрешить выпуск нового ключа?"
                            : "Остановить все показы и заблокировать этот парк?",
                        )
                      )
                        void act(
                          {
                            action: s.blocked ? "allow" : "block",
                            carrier: s.carrier,
                          },
                          "Доступ обновлён",
                        );
                    }}
                  >
                    {s.blocked ? "Разрешить" : "Заблокировать"}
                  </button>
                </div>
              ))}
            </div>
          )}
          {!!past.length && (
            <details className="fm-card">
              <summary>Завершённые показы за 30 дней · {past.length}</summary>
              {past.map((r) => (
                <details key={r.id}>
                  <summary>
                    {num(r.order_id)} · {r.model} · {stamp(r.ended, true)}
                  </summary>
                  <p>{stamp(r.started, true)} · Подача</p>
                  {r.events.map((e) => (
                    <p key={e.at}>
                      {stamp(e.at, true)} · {e.stage}
                    </p>
                  ))}
                  <p>
                    {stamp(r.ended, true)} · {r.stage}
                  </p>
                </details>
              ))}
            </details>
          )}
        </fieldset>
      )}
    </section>
  );
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Mail,
  RefreshCw,
  Reply,
  Send,
  Trash2,
} from "lucide-react";
import "./support-inbox.css";

const states = {
  sent: "Принято почтовым сервером",
  sending: "Отправляется",
  failed: "Отправка не подтверждена",
  unknown: "Статус неизвестен. Проверьте почту перед повтором",
};
type Ticket = {
  id: number;
  version: number;
  email: string;
  message: string;
  created_at: string;
  archived: boolean;
  canReply: boolean;
  answers: {
    id: number;
    body: string;
    time: string;
    state: keyof typeof states;
  }[];
};
const date = (s: string) =>
  new Date(s).toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
const url = "/api/owner/support";

export default function SupportInbox() {
  const [data, set] = useState<{ tickets: Ticket[]; sender: string | null }>(),
    [archive, tab] = useState(false),
    [q, query] = useState(""),
    [busy, lock] = useState(false),
    [notice, say] = useState(""),
    [fault, error] = useState("");
  const [open, edit] = useState(0),
    [drafts, draft] = useState<Record<number, string>>({});
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw Error();
      const result = await r.json();
      if (n === seq.current) {
        set(result);
        error("");
      }
    } catch {
      if (n === seq.current)
        error("Не удалось обновить обращения. Проверьте вход в кабинет.");
    }
  }, []);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const initial = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 30000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      seq.current++;
    };
  }, [load]);
  async function act(
    t: Ticket,
    action: "reply" | "archive" | "restore" | "delete",
  ) {
    if (
      action === "delete" &&
      !confirm(
        "Навсегда удалить обращение №" +
          t.id +
          " и всю историю ответов? Восстановить их будет нельзя.",
      )
    )
      return;
    lock(true);
    say("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: t.id,
          version: t.version,
          action,
          body: action === "reply" ? drafts[t.id] : undefined,
        }),
      });
      const result = await r.json();
      if (!r.ok) {
        say(result.error);
        return;
      }
      say(
        "№" +
          t.id +
          " · " +
          {
            reply: "Почтовый сервер принял ответ для " + t.email,
            archive: "В архиве",
            restore: "Возвращено во входящие",
            delete: "Удалено",
          }[action],
      );
      if (action === "reply" || action === "delete")
        draft((prev) => ({ ...prev, [t.id]: "" }));
      if (open === t.id) edit(0);
    } catch {
      say("Статус не получен. Обновите историю перед повторной отправкой.");
    } finally {
      await load();
      lock(false);
    }
  }
  const all = data?.tickets || [];
  const visible = all.filter(
    (t) =>
      t.archived === archive &&
      (t.id + " " + t.email + " " + t.message)
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <section id="owner-support" className="owner-card tp-inbox">
      <h2>Обращения с сайта</h2>
      {data && (
        <p>
          {data.sender
            ? "Отправитель · TransPort <" + data.sender + ">"
            : "Отправка недоступна. Настройте SMTP площадки в Amvera."}
        </p>
      )}
      <div className="ti-row">
        {[false, true].map((a) => (
          <button
            key={String(a)}
            type="button"
            aria-pressed={archive === a}
            onClick={() => {
              tab(a);
              say("");
              edit(0);
              query("");
            }}
          >
            {a ? "Архив" : "Входящие"} ·{" "}
            {all.filter((t) => t.archived === a).length}
          </button>
        ))}
        <input
          type="search"
          aria-label="Поиск обращений"
          placeholder="Номер, email или текст"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        <button type="button" onClick={() => void load()} disabled={busy}>
          <RefreshCw size={15} />
          Обновить
        </button>
      </div>
      {fault && <p role="alert">{fault}</p>}
      {notice && <p role="status">{notice}</p>}
      {!visible.length && (
        <p>
          {!data
            ? fault
              ? ""
              : "Загрузка…"
            : q
              ? "Ничего не найдено"
              : archive
                ? "Архив пуст"
                : "Нет входящих обращений"}
        </p>
      )}
      {visible.map((t) => {
        const sending = t.answers.some((a) => a.state === "sending");
        const text = drafts[t.id] || "";
        return (
          <article key={t.id}>
            <div className="ti-row">
              <Mail size={16} />
              <b>{t.email || "Email не указан"}</b>
              <small>
                №{t.id} · {date(t.created_at)}
              </small>
            </div>
            <p>{t.message}</p>
            {t.answers.map((a) => (
              <div className="ti-answer" key={a.id}>
                <small>
                  TransPort · {date(a.time)} · {states[a.state]}
                </small>
                <p>{a.body}</p>
              </div>
            ))}
            <div className="ti-row">
              {!archive && (
                <button
                  type="button"
                  className="ti-primary"
                  disabled={busy || sending || !t.canReply || !data?.sender}
                  onClick={() => edit(open === t.id ? 0 : t.id)}
                >
                  <Reply size={16} />
                  {open === t.id
                    ? "Свернуть"
                    : t.answers.length
                      ? "Ответить ещё"
                      : "Ответить"}
                </button>
              )}
              {!t.canReply && <small>Нет корректного адреса для ответа</small>}
              <button
                type="button"
                disabled={busy || sending}
                onClick={() => void act(t, archive ? "restore" : "archive")}
              >
                {archive ? (
                  <>
                    <ArchiveRestore size={15} />
                    Восстановить
                  </>
                ) : (
                  <>
                    <Archive size={15} />В архив
                  </>
                )}
              </button>
              {archive && (
                <button
                  type="button"
                  className="ti-danger"
                  disabled={busy || sending}
                  onClick={() => void act(t, "delete")}
                >
                  <Trash2 size={15} />
                  Удалить навсегда
                </button>
              )}
            </div>
            {!archive && open === t.id && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(t, "reply");
                }}
              >
                <label>
                  Ответ на {t.email}
                  <textarea
                    required
                    disabled={busy}
                    value={text}
                    maxLength={5000}
                    rows={5}
                    placeholder="Напишите ответ…"
                    onChange={(e) =>
                      draft({ ...drafts, [t.id]: e.target.value })
                    }
                  />
                </label>
                <div className="ti-row">
                  <button
                    className="ti-primary"
                    disabled={busy || sending || !text.trim() || !data?.sender}
                  >
                    <Send size={15} />
                    Отправить на почту
                  </button>
                  <small>{text.length} / 5000</small>
                </div>
              </form>
            )}
          </article>
        );
      })}
    </section>
  );
}

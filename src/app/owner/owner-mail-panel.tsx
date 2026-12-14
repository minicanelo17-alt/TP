"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  CircleAlert,
  Copy,
  Mail,
  Plug,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from "lucide-react";

type MailItem = {
  id: string;
  email: string;
  kind: string;
  provider: string;
  status: string;
  subject: string;
  codePreview: string | null;
  error: string | null;
  createdAt: string;
};
type Settings = {
  provider: "smtp" | "resend";
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPassword: boolean;
  hasResendKey: boolean;
  fromEmail: string;
  fromName: string;
  previewMode: boolean;
  updatedAt: string | null;
  lastCheckAt: string | null;
  lastCheckStatus: "ok" | "failed" | null;
  lastCheckMessage: string | null;
  fromEnvironment: boolean;
};
type MailLog = {
  provider: string;
  source: string;
  from: string | null;
  previewMode: boolean;
  settings: Settings;
  items: MailItem[];
};

type Preset = { id: string; label: string; host: string; port: number; secure: boolean; note: string };

const presets: Preset[] = [
  { id: "yandex-postbox", label: "Yandex Cloud Postbox (наш выбор)", host: "postbox.cloud.yandex.net", port: 465, secure: true, note: "Логин — Идентификатор API-ключа, пароль — Секретный ключ сервисного аккаунта postbox.sender." },
  { id: "yandex", label: "Яндекс 360 / Яндекс Почта", host: "smtp.yandex.ru", port: 465, secure: true, note: "Нужен пароль приложения: Яндекс ID → Безопасность → Пароли приложений → «Почта»." },
  { id: "mail", label: "Mail.ru / VK WorkMail", host: "smtp.mail.ru", port: 465, secure: true, note: "Включите доступ по протоколу SMTP и создайте пароль для внешнего приложения." },
  { id: "timeweb", label: "Timeweb / Beget / REG.RU (хостинг)", host: "smtp.timeweb.ru", port: 465, secure: true, note: "Логин — полный адрес ящика, пароль — от почты, а не от панели." },
  { id: "gmail", label: "Google Workspace / Gmail", host: "smtp.gmail.com", port: 465, secure: true, note: "Только с паролем приложения (нужна двухэтапная аутентификация)." },
  { id: "custom", label: "Свой сервер", host: "", port: 587, secure: false, note: "Для порта 587 используется STARTTLS, для 465 — сразу TLS." },
];

const envBlock = `SMTP_HOST=smtp.yandex.ru
SMTP_PORT=465
SMTP_USER=robot@ваш-домен.ru
SMTP_PASSWORD=пароль-приложения
MAIL_FROM=robot@ваш-домен.ru
MAIL_FROM_NAME=TransPort
MAIL_PREVIEW_MODE=off`;

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="owner-mail-copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      }}
    >
      <Copy size={13} /> {copied ? "Скопировано" : "Скопировать"}
    </button>
  );
};

export default function OwnerMailPanel() {
  const [log, setLog] = useState<MailLog | null>(null);
  const [form, setForm] = useState({
    provider: "smtp" as "smtp" | "resend",
    smtpHost: "",
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: "",
    smtpPassword: "",
    resendKey: "",
    fromEmail: "",
    fromName: "TransPort",
    previewMode: false,
  });
  const [preset, setPreset] = useState("yandex-postbox");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [checkResult, setCheckResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const applyLog = useCallback((data: MailLog) => {
    setLog(data);
    setForm((prev) => ({
      ...prev,
      provider: data.settings.provider,
      smtpHost: data.settings.smtpHost,
      smtpPort: data.settings.smtpPort,
      smtpSecure: data.settings.smtpSecure,
      smtpUser: data.settings.smtpUser,
      smtpPassword: "",
      resendKey: "",
      fromEmail: data.settings.fromEmail,
      fromName: data.settings.fromName,
      previewMode: data.settings.previewMode,
    }));
  }, []);

  const load = useCallback(async () => {
    const response = await fetch("/api/owner/mail", { cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить настройки почты.");
    applyLog((await response.json()) as MailLog);
  }, [applyLog]);

  useEffect(() => {
    load().catch((cause) => setError(cause instanceof Error ? cause.message : "Ошибка загрузки почты."));
  }, [load]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true); setError(""); setNotice(""); setCheckResult(null);
    try {
      const response = await fetch("/api/owner/mail", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить настройки.");
      setNotice(data.message || "Настройки сохранены.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить настройки.");
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    setBusy(true); setError(""); setNotice(""); setCheckResult(null);
    try {
      const response = await fetch("/api/owner/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check" }),
      });
      const data = await response.json();
      setCheckResult({ ok: Boolean(data.ok), message: data.message || data.error || "Проверка завершена." });
      await load();
    } catch {
      setCheckResult({ ok: false, message: "Не удалось выполнить проверку." });
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", to: testEmail }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось отправить письмо.");
      setNotice(data.message);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить письмо.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (payload: Record<string, unknown>) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/owner/mail", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось удалить.");
      setNotice(data.message || "Готово.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось удалить.");
    } finally {
      setBusy(false);
    }
  };

  const pickPreset = (id: string) => {
    setPreset(id);
    const item = presets.find((entry) => entry.id === id);
    if (!item) return;
    setForm((prev) => ({
      ...prev,
      provider: "smtp",
      smtpHost: item.host || prev.smtpHost,
      smtpPort: item.port,
      smtpSecure: item.secure,
    }));
  };

  const currentPreset = presets.find((entry) => entry.id === preset) || presets[0];
  const statusLabel = log?.provider === "smtp"
    ? "SMTP подключён"
    : log?.provider === "resend"
      ? "Resend подключён"
      : log?.provider === "disabled"
        ? "Отправка отключена"
        : "Демонстрационный режим";

  return (
    <div id="owner-mail" className="owner-card owner-mail">
      <h2>Почта и восстановление пароля <Mail size={19} /></h2>
      <p>
        Здесь подключается реальная доставка кодов восстановления пароля. Настройки хранятся в базе в зашифрованном виде,
        поэтому их можно менять без правки переменных окружения и перезапуска приложения.
      </p>

      <div className={`owner-mail-state ${log?.provider === "smtp" || log?.provider === "resend" ? "ok" : "warn"}`}>
        <div>
          <strong>{statusLabel}</strong>
          <small>
            {log?.source === "environment" ? "источник: переменные окружения" : log?.source === "database" ? "источник: настройки в кабинете" : "источник: нет настроек"}
            {log?.from ? ` · отправитель: ${log.from}` : ""}
            {log?.settings.updatedAt ? ` · обновлено ${new Date(log.settings.updatedAt).toLocaleString("ru-RU")}` : ""}
          </small>
        </div>
        {(log?.provider === "smtp" || log?.provider === "resend") ? <CheckCircle2 size={20} /> : <TriangleAlert size={20} />}
      </div>

      {log?.provider === "preview" && (
        <div className="owner-mail-warn" role="status">
          Сейчас письма не отправляются: код показывается пользователю на странице восстановления. Заполните настройки ниже,
          выключите «демо-режим» и нажмите «Проверить соединение».
        </div>
      )}
      {log?.settings.fromEnvironment && (
        <div className="owner-mail-warn" role="status">
          Доставка уже включена через переменные окружения. Значения из кабинета не используются, пока переменные заданы.
        </div>
      )}

      <form className="owner-mail-form" onSubmit={save}>
        <div className="owner-mail-providers" role="group" aria-label="Способ отправки">
          <button type="button" className={form.provider === "smtp" ? "active" : ""} onClick={() => setForm({ ...form, provider: "smtp" })}>
            SMTP-сервер
          </button>
          <button type="button" className={form.provider === "resend" ? "active" : ""} onClick={() => setForm({ ...form, provider: "resend" })}>
            Resend (API)
          </button>
        </div>

        {form.provider === "smtp" ? (
          <>
            <label>
              Готовый провайдер
              <select value={preset} onChange={(event) => pickPreset(event.target.value)}>
                {presets.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
              <small>{currentPreset.note}</small>
            </label>
            <div className="owner-mail-grid">
              <label>
                SMTP-сервер
                <input value={form.smtpHost} onChange={(event) => setForm({ ...form, smtpHost: event.target.value })} placeholder="smtp.yandex.ru" />
              </label>
              <label>
                Порт
                <input type="number" min={1} max={65535} value={form.smtpPort} onChange={(event) => setForm({ ...form, smtpPort: Number(event.target.value), smtpSecure: Number(event.target.value) === 465 })} />
              </label>
            </div>
            <label className="owner-mail-switch">
              <input type="checkbox" checked={form.smtpSecure} onChange={(event) => setForm({ ...form, smtpSecure: event.target.checked })} />
              <span>Шифрование TLS сразу (порт 465). Снимите для STARTTLS (порт 587).</span>
            </label>
            <div className="owner-mail-grid">
              <label>
                Логин (Key ID для Postbox)
                <input value={form.smtpUser} onChange={(event) => setForm({ ...form, smtpUser: event.target.value })} placeholder="Идентификатор API-ключа" autoComplete="off" />
              </label>
              <label>
                Пароль (Секретный ключ)
                <input type="password" value={form.smtpPassword} onChange={(event) => setForm({ ...form, smtpPassword: event.target.value })} placeholder={log?.settings.hasSmtpPassword ? "Сохранён — заполните, чтобы заменить" : "Секретный ключ API"} autoComplete="new-password" />
              </label>
            </div>
          </>
        ) : (
          <label>
            API-ключ Resend
            <input type="password" value={form.resendKey} onChange={(event) => setForm({ ...form, resendKey: event.target.value })} placeholder={log?.settings.hasResendKey ? "Сохранён — заполните, чтобы заменить" : "re_xxxxxxxx"} autoComplete="new-password" />
            <small>Домен из поля «Отправитель» должен быть подтверждён в Resend (Records: SPF, DKIM). Ключ создаётся в Resend → API Keys.</small>
          </label>
        )}

        <div className="owner-mail-grid">
          <label>
            Email отправителя
            <input type="email" required value={form.fromEmail} onChange={(event) => setForm({ ...form, fromEmail: event.target.value })} placeholder="robot@notify.transportforpassengers.ru" />
          </label>
          <label>
            Имя отправителя
            <input value={form.fromName} maxLength={80} onChange={(event) => setForm({ ...form, fromName: event.target.value })} placeholder="TransPort" />
          </label>
        </div>

        <label className="owner-mail-switch">
          <input type="checkbox" checked={form.previewMode} onChange={(event) => setForm({ ...form, previewMode: event.target.checked })} />
          <span>Демо-режим: письма не отправлять, код показывать на странице. Выключите после настройки.</span>
        </label>

        <div className="owner-mail-actions">
          <button type="submit" className="primary" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить настройки"}</button>
          <button type="button" disabled={busy || !log} onClick={() => void check()}><Plug size={14} /> Проверить соединение</button>
          <button type="button" disabled={busy || !log?.items.length} onClick={() => void remove({ scope: "journal" })}><RefreshCw size={14} /> Очистить журнал</button>
          <button type="button" disabled={busy || log?.source !== "database"} onClick={() => void remove({ scope: "settings" })}><Trash2 size={14} /> Удалить настройки из кабинета</button>
        </div>
      </form>

      {error && <div className="owner-error" role="alert"><CircleAlert size={16} /> {error}</div>}
      {notice && <p className="owner-save-notice" role="status">{notice}</p>}
      {checkResult && (
        <div className={`owner-mail-check ${checkResult.ok ? "ok" : "bad"}`} role="status">
          {checkResult.ok ? <CheckCircle2 size={16} /> : <CircleAlert size={16} />} {checkResult.message}
        </div>
      )}
      {log?.settings.lastCheckMessage && !checkResult && (
        <p className="owner-mail-lastcheck">
          Последняя проверка {log.settings.lastCheckAt ? new Date(log.settings.lastCheckAt).toLocaleString("ru-RU") : ""}:{" "}
          <b className={log.settings.lastCheckStatus === "ok" ? "ok" : "bad"}>{log.settings.lastCheckMessage}</b>
        </p>
      )}

      <form className="owner-mail-test" onSubmit={sendTest}>
        <label>
          Тестовое письмо
          <input type="email" required maxLength={254} placeholder="ваш@email.ru" value={testEmail} onChange={(event) => setTestEmail(event.target.value)} />
        </label>
        <button type="submit" disabled={busy}><Send size={14} /> Отправить тестовое письмо</button>
      </form>

      <div className="owner-mail-guide">
        <button type="button" className="owner-mail-guide-toggle" onClick={() => setGuideOpen((value) => !value)} aria-expanded={guideOpen}>
          <ShieldCheck size={16} /> {guideOpen ? "Скрыть инструкцию по подключению" : "Пошаговая инструкция по подключению почты"}
        </button>
        {guideOpen && (
          <div className="owner-mail-guide-body">
            <h3>Вариант 1. SMTP (Яндекс 360, Mail.ru, свой сервер)</h3>
            <ol>
              <li>Заведите отдельный ящик на своём домене, например <code>robot@trans-port.ru</code>. Не используйте личный ящик владельца.</li>
              <li>В настройках почты включите доступ по SMTP и создайте <b>пароль приложения</b>: Яндекс ID → Безопасность → Пароли приложений → «Почта»; Mail.ru → Настройки → Безопасность → Пароли для внешних приложений.</li>
              <li>В форме выше выберите провайдера, укажите сервер, порт <code>465</code> (TLS) или <code>587</code> (STARTTLS), логин и пароль приложения.</li>
              <li>В поле «Email отправителя» укажите тот же адрес, что в логине: почтовые службы отклоняют письма с подменённым отправителем.</li>
              <li>Снимите «Демо-режим», нажмите «Сохранить настройки», затем «Проверить соединение».</li>
              <li>Отправьте тестовое письмо на свой адрес и проверьте папку «Спам».</li>
            </ol>
            <h3>Вариант 2. Resend (без SMTP, самый быстрый)</h3>
            <ol>
              <li>Зарегистрируйтесь на resend.com и добавьте домен отправителя.</li>
              <li>Пропишите DNS-записи, которые покажет Resend: SPF (<code>TXT</code>), DKIM (<code>TXT</code>) и при желании DMARC (<code>_dmarc</code>). Дождитесь статуса Verified.</li>
              <li>Создайте API-ключ (Sending access) и вставьте его в форме выше, выберите «Resend (API)».</li>
              <li>Укажите отправителя на подтверждённом домене, снимите «Демо-режим», сохраните и проверьте соединение.</li>
            </ol>
            <h3>Даже без панели: переменные окружения</h3>
            <p>Если удобнее хранить секреты в Amvera, задайте переменные и перезапустите приложение — они имеют приоритет над настройками из кабинета.</p>
            <pre>{envBlock}</pre>
            <CopyButton text={envBlock} />
            <h3>Если письма не приходят</h3>
            <ul>
              <li><b>«Invalid login» / 535</b> — используется обычный пароль вместо пароля приложения, либо отключён SMTP в почте.</li>
              <li><b>Отправитель отклонён</b> — адрес в поле «Email отправителя» не совпадает с логином/подтверждённым доменом.</li>
              <li><b>Письмо в «Спаме»</b> — добавьте SPF и DKIM записи у домена, не отправляйте с бесплатного ящика.</li>
              <li><b>Таймаут соединения</b> — хостинг блокирует порт: попробуйте <code>587</code> или Resend по HTTPS.</li>
              <li><b>Всё равно не работает</b> — посмотрите журнал ниже: там сохраняется точный текст ошибки почтового сервера.</li>
            </ul>
            <p className="owner-mail-guide-note">
              Пароли и API-ключи шифруются перед записью в базу. В журнале сохраняются адреса и ошибки доставки, сами коды — только в демо-режиме.
              Срок действия кода — 10 минут, затем он автоматически перестаёт работать.
            </p>
          </div>
        )}
      </div>

      <h3 className="owner-mail-journal-title">Журнал писем · {log?.items.length ?? 0}</h3>
      <div className="owner-list">
        {log?.items.length ? log.items.map((item) => (
          <div className="owner-entry owner-mail-entry" key={item.id}>
            <div>
              <strong>{item.email}</strong>
              <small>
                {new Date(item.createdAt).toLocaleString("ru-RU")} · {item.kind === "password_changed" ? "уведомление о смене пароля" : "код восстановления"} · {item.provider} ·{" "}
                <span className={`owner-mail-status ${item.status}`}>
                  {item.status === "sent" ? "отправлено" : item.status === "preview" ? "демо-режим" : "ошибка"}
                </span>
              </small>
              <p>{item.codePreview ? <>Код (демо): <b>{item.codePreview}</b></> : item.error ? item.error : item.subject}</p>
            </div>
            <button disabled={busy} onClick={() => void remove({ id: item.id })}><Trash2 size={15} /> Удалить</button>
          </div>
        )) : <div className="owner-empty">Писем пока не было.</div>}
      </div>
    </div>
  );
}

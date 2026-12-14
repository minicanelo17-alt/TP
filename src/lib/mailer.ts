import nodemailer from "nodemailer";
import { db } from "@/db";
import { mailMessages } from "@/db/schema";
import { getMailConfig, recordMailCheck, type MailConfig } from "@/lib/mail-settings";

// Отправка писем платформы.
//   smtp    — обычный почтовый сервер через nodemailer (Яндекс 360, Mail.ru, свой сервер);
//   resend  — HTTPS API Resend (достаточно ключа);
//   preview — почта ещё не подключена: письмо не уходит, код показывается в интерфейсе
//             и в журнале владельца, чтобы сценарий можно было проверить;
//   disabled — демо-режим отключён, отправка возвращает ошибку.
// Настройки берутся из переменных окружения или из кабинета владельца (таблица mail_settings).

export type MailKind = "password_reset" | "password_changed" | "test";
export type DeliveryResult = {
  provider: "smtp" | "resend" | "preview";
  status: "sent" | "preview";
  codePreview: string | null;
};

type MailPayload = {
  to: string;
  subject: string;
  text: string;
  html: string;
  kind: MailKind;
  userId?: string | null;
  code?: string | null;
};

export const mailFromName = (config?: MailConfig) => config?.fromName || "TransPort";
export const mailFrom = (config?: MailConfig) => config?.fromEmail || "";

const normalizedFrom = (config: MailConfig) =>
  config.fromName ? `"${config.fromName.replace(/"/g, "")}" <${config.fromEmail}>` : config.fromEmail;

function smtpTransport(config: MailConfig) {
  if (!config.smtpHost || !config.smtpUser || !config.smtpPassword) {
    throw new Error("SMTP настроен не полностью: нужны сервер, логин и пароль.");
  }
  return nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    // STARTTLS обязателен на 587. Для нестандартных портов поведение задаётся
    // переменной SMTP_REQUIRE_TLS, иначе используется обычное соединение.
    ...(config.smtpSecure
      ? {}
      : { requireTLS: process.env.SMTP_REQUIRE_TLS ? process.env.SMTP_REQUIRE_TLS === "true" : config.smtpPort === 587 }),
    auth: { user: config.smtpUser, pass: config.smtpPassword },
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 25_000,
  });
}

async function sendViaSmtp(config: MailConfig, payload: MailPayload) {
  const transport = smtpTransport(config);
  try {
    await transport.sendMail({
      from: normalizedFrom(config),
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      ...(config.smtpUser && config.fromEmail.toLowerCase() !== config.smtpUser.toLowerCase()
        ? { replyTo: config.fromEmail }
        : {}),
    });
  } finally {
    transport.close();
  }
}

async function sendViaResend(config: MailConfig, payload: MailPayload) {
  if (!config.resendKey) throw new Error("Ключ Resend не задан.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: normalizedFrom(config),
      to: [payload.to],
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    let message = detail.slice(0, 400);
    try {
      const parsed = JSON.parse(detail) as { message?: string };
      if (parsed.message) message = parsed.message;
    } catch {
      // оставляем текст как есть
    }
    throw new Error(`Resend ${response.status}: ${message}`);
  }
}

async function writeLog(
  payload: MailPayload,
  provider: "smtp" | "resend" | "preview",
  status: "sent" | "preview" | "failed",
  error?: string,
) {
  try {
    await db.insert(mailMessages).values({
      userId: payload.userId || null,
      toEmail: payload.to,
      kind: payload.kind === "test" ? "password_reset" : payload.kind,
      provider,
      status,
      subject: payload.subject,
      codePreview: status === "preview" ? payload.code || null : null,
      error: error ? error.slice(0, 500) : null,
    });
  } catch {
    // Журнал не должен ломать отправку письма.
  }
}

/** Доставляет письмо и всегда фиксирует попытку в журнале. */
export async function deliverMail(payload: MailPayload): Promise<DeliveryResult> {
  const config = await getMailConfig();
  if (config.provider === "disabled") {
    throw new Error("Отправка писем отключена. Подключите SMTP или Resend в кабинете владельца (/owner#owner-mail).");
  }
  if (config.provider === "preview") {
    await writeLog(payload, "preview", "preview");
    return { provider: "preview", status: "preview", codePreview: payload.code || null };
  }
  try {
    if (config.provider === "smtp") await sendViaSmtp(config, payload);
    else await sendViaResend(config, payload);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Неизвестная ошибка почты.";
    await writeLog(payload, config.provider, "failed", message);
    throw new Error(`Не удалось отправить письмо: ${message}`);
  }
  await writeLog(payload, config.provider, "sent");
  return { provider: config.provider, status: "sent", codePreview: null };
}

/** Проверка настроек без отправки письма: соединение и авторизация SMTP / ключ Resend. */
export async function checkMailDelivery(): Promise<{ ok: boolean; message: string; provider: string; source: string }> {
  const config = await getMailConfig();
  if (config.provider === "preview") {
    const message = "Почта не подключена: работает демо-режим, письма на самом деле не уходят.";
    await recordMailCheck("failed", message);
    return { ok: false, message, provider: config.provider, source: config.source };
  }
  if (config.provider === "disabled") {
    const message = "Отправка отключена: задайте настройки SMTP или Resend.";
    await recordMailCheck("failed", message);
    return { ok: false, message, provider: config.provider, source: config.source };
  }
  try {
    if (config.provider === "smtp") {
      const transport = smtpTransport(config);
      try {
        await transport.verify();
      } finally {
        transport.close();
      }
    } else {
      const response = await fetch("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${config.resendKey}` },
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`Resend ${response.status}: ${detail.slice(0, 200)}`);
      }
    }
    const message = `${config.provider === "smtp" ? "SMTP" : "Resend"}: соединение и авторизация успешны. Письма уходят от ${config.fromEmail}.`;
    await recordMailCheck("ok", message);
    return { ok: true, message, provider: config.provider, source: config.source };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Не удалось проверить почтовые настройки.";
    await recordMailCheck("failed", message);
    return { ok: false, message, provider: config.provider, source: config.source };
  }
}

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

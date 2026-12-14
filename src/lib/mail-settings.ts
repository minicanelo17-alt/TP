import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mailSettings } from "@/db/schema";

// Настройки почты хранятся в базе, чтобы владелец мог подключить реальную
// доставку из кабинета без правки переменных окружения и перезапуска.
// Пароли и API-ключи шифруются AES-256-GCM; ключ выводится из секрета сервера.
// Переменные окружения SMTP_*/RESEND_API_KEY остаются как приоритетный
// источник: если они заданы, значения из базы не используются.

const ROW_ID = "default";

function encryptionKey() {
  const secret =
    (process.env.MAIL_SECRET || "").trim() ||
    (process.env.PLATFORM_ADMIN_KEY || "").trim() ||
    (process.env.DATABASE_URL || "").trim() ||
    "transport-local-mail";
  return createHash("sha256").update(`mail-settings:${secret}`).digest();
}

function encrypt(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${encrypted.toString("base64url")}`;
}

function decrypt(value: string | null | undefined): string {
  if (!value) return "";
  const parts = value.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return "";
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

export type MailConfig = {
  provider: "smtp" | "resend" | "preview" | "disabled";
  source: "database" | "environment" | "none";
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  resendKey: string;
  fromEmail: string;
  fromName: string;
  previewMode: boolean;
};

export type StoredMailSettings = typeof mailSettings.$inferSelect;

const clean = (value: string | null | undefined) => (value || "").trim();

/** Открытые настройки для формы владельца (секреты не возвращаются). */
export type MailSettingsView = {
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

export async function readMailSettingsRow(): Promise<StoredMailSettings | null> {
  try {
    const [row] = await db.select().from(mailSettings).where(eq(mailSettings.id, ROW_ID)).limit(1);
    return row ?? null;
  } catch {
    return null;
  }
}

/** Итоговая конфигурация: сначала окружение, затем база, затем демо-режим. */
export async function getMailConfig(): Promise<MailConfig> {
  const envFrom = clean(process.env.MAIL_FROM) || clean(process.env.SMTP_FROM);
  const envFromName = clean(process.env.MAIL_FROM_NAME) || "TransPort";
  const envPreview = clean(process.env.MAIL_PREVIEW_MODE).toLowerCase() === "on";
  const envProvider: MailConfig["provider"] =
    clean(process.env.SMTP_HOST) && clean(process.env.SMTP_USER) && clean(process.env.SMTP_PASSWORD)
      ? "smtp"
      : clean(process.env.RESEND_API_KEY)
        ? "resend"
        : envPreview || !clean(process.env.MAIL_PREVIEW_MODE)
          ? "preview"
          : "disabled";

  if (envProvider === "smtp" || envProvider === "resend") {
    const port = Number(clean(process.env.SMTP_PORT) || 465);
    return {
      provider: envProvider,
      source: "environment",
      smtpHost: clean(process.env.SMTP_HOST),
      smtpPort: Number.isInteger(port) ? port : 465,
      smtpSecure: clean(process.env.SMTP_SECURE) ? clean(process.env.SMTP_SECURE).toLowerCase() === "true" : port === 465,
      smtpUser: clean(process.env.SMTP_USER),
      smtpPassword: clean(process.env.SMTP_PASSWORD),
      resendKey: clean(process.env.RESEND_API_KEY),
      fromEmail: envFrom || clean(process.env.SMTP_USER),
      fromName: envFromName,
      previewMode: false,
    };
  }

  const row = await readMailSettingsRow();
  const dbPassword = decrypt(row?.smtpPassword);
  const dbResend = decrypt(row?.resendKey);
  const dbFrom = clean(row?.fromEmail);
  const dbReady =
    row &&
    !row.previewMode &&
    clean(row.fromEmail) &&
    ((row.provider === "smtp" && clean(row.smtpHost) && clean(row.smtpUser) && dbPassword) ||
      (row.provider === "resend" && dbResend));

  if (row && dbReady) {
    return {
      provider: row.provider,
      source: "database",
      smtpHost: clean(row.smtpHost),
      smtpPort: row.smtpPort || 465,
      smtpSecure: row.smtpSecure,
      smtpUser: clean(row.smtpUser),
      smtpPassword: dbPassword,
      resendKey: dbResend,
      fromEmail: dbFrom,
      fromName: clean(row.fromName) || "TransPort",
      previewMode: false,
    };
  }

  return {
    provider: envProvider === "disabled" ? "disabled" : "preview",
    source: "none",
    smtpHost: "",
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: "",
    smtpPassword: "",
    resendKey: "",
    fromEmail: envFrom || "",
    fromName: envFromName,
    previewMode: envProvider !== "disabled",
  };
}

/** Маскированные настройки для кабинета владельца. */
export async function getMailSettingsView(): Promise<MailSettingsView> {
  const row = await readMailSettingsRow();
  const config = await getMailConfig();
  return {
    provider: row?.provider || (clean(process.env.RESEND_API_KEY) ? "resend" : "smtp"),
    smtpHost: clean(row?.smtpHost) || clean(process.env.SMTP_HOST),
    smtpPort: row?.smtpPort || Number(clean(process.env.SMTP_PORT) || 465),
    smtpSecure: row?.smtpSecure ?? (Number(clean(process.env.SMTP_PORT) || 465) === 465),
    smtpUser: clean(row?.smtpUser) || clean(process.env.SMTP_USER),
    hasSmtpPassword: Boolean(decrypt(row?.smtpPassword) || clean(process.env.SMTP_PASSWORD)),
    hasResendKey: Boolean(decrypt(row?.resendKey) || clean(process.env.RESEND_API_KEY)),
    fromEmail: clean(row?.fromEmail) || clean(process.env.MAIL_FROM) || clean(process.env.SMTP_FROM) || "",
    fromName: clean(row?.fromName) || clean(process.env.MAIL_FROM_NAME) || "TransPort",
    previewMode: row ? row.previewMode : config.provider === "preview",
    updatedAt: row?.updatedAt?.toISOString() || null,
    lastCheckAt: row?.lastCheckAt?.toISOString() || null,
    lastCheckStatus: row?.lastCheckStatus || null,
    lastCheckMessage: row?.lastCheckMessage || null,
    fromEnvironment: config.source === "environment",
  };
}

export type SaveMailInput = {
  provider?: unknown;
  smtpHost?: unknown;
  smtpPort?: unknown;
  smtpSecure?: unknown;
  smtpUser?: unknown;
  smtpPassword?: unknown;
  resendKey?: unknown;
  fromEmail?: unknown;
  fromName?: unknown;
  previewMode?: unknown;
};

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const bool = (value: unknown) => value === true || value === "true" || value === "on";

/** Сохраняет настройки из формы. Пустой пароль/ключ означает «не менять». */
export async function saveMailSettings(input: SaveMailInput): Promise<MailSettingsView> {
  const provider = input.provider === "resend" ? "resend" : "smtp";
  const smtpHost = str(input.smtpHost, 200);
  const smtpPort = Number(input.smtpPort ?? 465);
  const smtpUser = str(input.smtpUser, 200);
  const smtpPasswordRaw = str(input.smtpPassword, 400);
  const resendKeyRaw = str(input.resendKey, 400);
  const fromEmail = str(input.fromEmail, 254).toLowerCase();
  const fromName = str(input.fromName, 80) || "TransPort";
  const previewMode = bool(input.previewMode);
  const smtpSecure = input.smtpSecure === undefined ? smtpPort === 465 : bool(input.smtpSecure);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) throw new Error("Укажите корректный email отправителя.");
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) throw new Error("Порт SMTP должен быть от 1 до 65535.");
  if (!previewMode) {
    if (provider === "smtp" && (!smtpHost || !smtpUser)) throw new Error("Для SMTP укажите сервер, логин и пароль.");
    if (provider === "resend" && !resendKeyRaw && !(await getMailSettingsView()).hasResendKey) {
      throw new Error("Для Resend укажите API-ключ.");
    }
  }

  const existing = await readMailSettingsRow();
  const smtpPassword = smtpPasswordRaw ? encrypt(smtpPasswordRaw) : existing?.smtpPassword ?? null;
  const resendKey = resendKeyRaw ? encrypt(resendKeyRaw) : existing?.resendKey ?? null;

  await db
    .insert(mailSettings)
    .values({
      id: ROW_ID,
      provider,
      smtpHost: smtpHost || null,
      smtpPort,
      smtpSecure,
      smtpUser: smtpUser || null,
      smtpPassword,
      resendKey,
      fromEmail,
      fromName,
      previewMode,
    })
    .onConflictDoUpdate({
      target: mailSettings.id,
      set: {
        provider,
        smtpHost: smtpHost || null,
        smtpPort,
        smtpSecure,
        smtpUser: smtpUser || null,
        smtpPassword,
        resendKey,
        fromEmail,
        fromName,
        previewMode,
        updatedAt: new Date(),
      },
    });

  return getMailSettingsView();
}

export async function clearMailSettings() {
  await db.delete(mailSettings).where(eq(mailSettings.id, ROW_ID));
}

export async function recordMailCheck(status: "ok" | "failed", message: string) {
  await db
    .update(mailSettings)
    .set({ lastCheckAt: new Date(), lastCheckStatus: status, lastCheckMessage: message.slice(0, 400) })
    .where(eq(mailSettings.id, ROW_ID))
    .catch(() => undefined);
}

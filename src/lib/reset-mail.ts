import nodemailer from "nodemailer";
import { RESET_CODE_MINUTES } from "@/lib/password-reset-policy";

function smtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM?.trim();
  if (!host || !user || !pass || !from || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(from) ||
      ![465, 587, 2525].includes(port)) return null;
  return { host, port, user, pass, from };
}

export function supportSender() {
  return smtpConfig()?.from ?? null;
}

export function resetMailConfigured() {
  return smtpConfig() !== null;
}

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

export async function sendAccountMail(email: string, subject: string, text: string) {
  const config = smtpConfig();
  if (!config) throw new Error("SMTP is not configured for account emails.");
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      requireTLS: config.port !== 465,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  await transporter.sendMail({
    from: { name: "TransPort", address: config.from },
    to: { name: "", address: email },
    subject,
    text,
  });
}

export function sendPasswordResetCode(email: string, code: string) {
  return sendAccountMail(email, "Код восстановления пароля TransPort", [
    "Здравствуйте!",
    "Ваш одноразовый код для смены пароля TransPort:",
    code,
    `Код действует ${RESET_CODE_MINUTES} минут. Введите его на странице восстановления пароля.`,
    "Если вы не запрашивали восстановление, проигнорируйте письмо. Никому не сообщайте этот код.",
    "Команда TransPort",
  ].join("\n\n"));
}

export function sendPasswordChangedNotice(email: string) {
  return sendAccountMail(email, "Пароль TransPort изменён", [
    "Здравствуйте!",
    "Пароль вашего аккаунта TransPort изменён. Для безопасности все прежние сеансы завершены.",
    "Если это сделали не вы, восстановите доступ на сайте TransPort и обратитесь в поддержку.",
    "Команда TransPort",
  ].join("\n\n"));
}

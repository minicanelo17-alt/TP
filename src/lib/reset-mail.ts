import nodemailer from "nodemailer";

export function resetMailConfigured() {
  const port = Number(process.env.SMTP_PORT);
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD &&
    process.env.SMTP_FROM && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.SMTP_FROM) &&
    (port === 465 || port === 587));
}

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

export async function sendPasswordResetCode(email: string, code: string) {
  if (!resetMailConfigured()) throw new Error("Почта для восстановления пароля ещё не настроена.");
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  await transporter.sendMail({
    from: `"TransPort" <${process.env.SMTP_FROM}>`,
    to: email,
    subject: "Код восстановления пароля TransPort",
    text: `Здравствуйте!\n\nВаш одноразовый код для смены пароля TransPort: ${code}\n\nКод действует 10 минут. Если вы не запрашивали восстановление, проигнорируйте письмо. Никому не сообщайте этот код.\n\nКоманда TransPort`,
  });
}

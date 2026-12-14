import { deliverMail, escapeHtml, type DeliveryResult } from "@/lib/mailer";
import { getMailConfig } from "@/lib/mail-settings";

export const RESET_CODE_TTL_MINUTES = 10;
export const RESET_MAX_ATTEMPTS = 5;

/** Настроена ли доставка кодов (боевой провайдер или демонстрационный режим). */
export async function resetMailConfigured() {
  return (await resetMailMode()) !== "disabled";
}

/** smtp | resend | preview | disabled — используется в интерфейсе и кабинете владельца. */
export async function resetMailMode() {
  return (await getMailConfig()).provider;
}

const layout = (options: { title: string; lead: string; code?: string; note: string; footer: string }) => `<!doctype html>
<html lang="ru"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(options.title)}</title></head>
<body style="margin:0;padding:0;background:#0b1f16;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.lead)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b1f16;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#10271c;border:1px solid #1d4230;border-radius:20px;overflow:hidden;font-family:'Manrope','Helvetica Neue',Arial,sans-serif;color:#e8f6ee;">
        <tr><td style="padding:26px 30px 18px;border-bottom:1px solid #1d4230;">
          <span style="font-size:19px;font-weight:800;letter-spacing:-0.5px;color:#ffffff;">TransPort<span style="color:#a6ff6b;">.</span></span>
          <span style="display:inline-block;margin-left:10px;padding:4px 9px;border-radius:999px;background:#a6ff6b1a;border:1px solid #a6ff6b45;color:#c9ffa8;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;">Заказные перевозки</span>
        </td></tr>
        <tr><td style="padding:30px;">
          <h1 style="margin:0 0 12px;font-size:25px;line-height:1.25;letter-spacing:-0.6px;color:#ffffff;">${escapeHtml(options.title)}</h1>
          <p style="margin:0 0 22px;font-size:14px;line-height:1.7;color:#b6cfc0;">${escapeHtml(options.lead)}</p>
          ${options.code ? `<div style="margin:0 0 22px;padding:20px;text-align:center;background:#0a1a12;border:1px dashed #a6ff6b66;border-radius:14px;">
            <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8fae9c;margin-bottom:8px;">Код подтверждения</div>
            <div style="font-family:'SFMono-Regular',Consolas,monospace;font-size:36px;font-weight:800;letter-spacing:10px;color:#a6ff6b;padding-left:10px;">${escapeHtml(options.code)}</div>
          </div>` : ""}
          <p style="margin:0;font-size:13px;line-height:1.7;color:#b6cfc0;">${escapeHtml(options.note)}</p>
          <div style="margin-top:26px;padding:14px 16px;background:#a6ff6b10;border:1px solid #a6ff6b33;border-radius:12px;font-size:12px;line-height:1.65;color:#cfe9d9;">
            Сотрудники TransPort никогда не просят назвать код из письма. Если вы не запрашивали восстановление пароля, просто удалите это письмо — доступ останется прежним.
          </div>
        </td></tr>
        <tr><td style="padding:18px 30px 26px;border-top:1px solid #1d4230;font-size:11px;line-height:1.7;color:#7f9c8b;">
          ${escapeHtml(options.footer)}<br />Автоматическое письмо, отвечать на него не нужно.
        </td></tr>
      </table>
      <p style="max-width:560px;margin:16px auto 0;font-size:10px;line-height:1.6;color:#5f7d6c;text-align:center;font-family:'Manrope',Arial,sans-serif;">TransPort · агрегатор заказных перевозок по России</p>
    </td></tr>
  </table>
</body></html>`;

/** Отправляет код восстановления на email регистрации. */
export async function sendPasswordResetCode(email: string, code: string, userId?: string | null): Promise<DeliveryResult> {
  const subject = `Код восстановления пароля TransPort: ${code}`;
  const text = [
    "Здравствуйте!",
    "",
    "Вы запросили смену пароля в TransPort.",
    `Код подтверждения: ${code}`,
    "",
    `Код действует ${RESET_CODE_TTL_MINUTES} минут и подходит только для одного изменения пароля.`,
    "Если вы не запрашивали восстановление, просто удалите письмо. Никому не сообщайте этот код.",
    "",
    "Команда TransPort",
  ].join("\n");
  const html = layout({
    title: "Восстановление пароля",
    lead: "Вы запросили смену пароля в TransPort. Введите код ниже на странице восстановления доступа.",
    code,
    note: `Код действует ${RESET_CODE_TTL_MINUTES} минут. После ввода вы сможете задать новый пароль и подтвердить его.`,
    footer: `Письмо отправлено на ${email} по запросу восстановления пароля.`,
  });
  return deliverMail({ to: email, subject, text, html, kind: "password_reset", userId, code });
}

/** Уведомление о том, что пароль уже изменён (best effort). */
export async function sendPasswordChangedNotice(email: string, userId?: string | null) {
  const subject = "Пароль TransPort изменён";
  const text = [
    "Здравствуйте!",
    "",
    "Пароль от вашего аккаунта TransPort только что изменён, все прежние сеансы завершены.",
    "Если это были вы — ничего делать не нужно. Если нет — сразу восстановите пароль ещё раз и напишите в поддержку.",
    "",
    "Команда TransPort",
  ].join("\n");
  const html = layout({
    title: "Пароль изменён",
    lead: "Пароль от вашего аккаунта TransPort только что изменили, а все прежние сеансы завершили.",
    note: "Если это были вы — ничего делать не нужно. Если изменение сделали не вы, восстановите пароль ещё раз и напишите в поддержку через кабинет.",
    footer: `Уведомление отправлено на ${email}.`,
  });
  try {
    return await deliverMail({ to: email, subject, text, html, kind: "password_changed", userId });
  } catch {
    return null;
  }
}

/** Отправка уведомлений по сделке (best effort). */
export async function sendAccountMail(email: string, subject: string, text: string, userId?: string | null) {
  const html = layout({
    title: subject,
    lead: text.split("\n")[0] || subject,
    note: text,
    footer: `Уведомление отправлено на ${email}.`,
  });
  return deliverMail({ to: email, subject, text, html, kind: "password_reset", userId });
}

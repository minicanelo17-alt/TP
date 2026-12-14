import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mailMessages } from "@/db/schema";
import { ownerLoggedIn } from "@/lib/owner-auth";
import { checkMailDelivery, deliverMail } from "@/lib/mailer";
import {
  clearMailSettings,
  getMailConfig,
  getMailSettingsView,
  recordMailCheck,
  saveMailSettings,
} from "@/lib/mail-settings";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const raw = await request.text();
    if (raw.length > 8000) return {};
    const parsed: unknown = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Журнал писем, маскированные настройки и текущий способ доставки. */
export async function GET() {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  try {
    const [rows, settings, config] = await Promise.all([
      db.select().from(mailMessages).orderBy(desc(mailMessages.createdAt)).limit(80),
      getMailSettingsView(),
      getMailConfig(),
    ]);
    return json({
      provider: config.provider,
      source: config.source,
      from: config.fromEmail || null,
      previewMode: config.provider === "preview",
      settings,
      items: rows.map((row) => ({
        id: row.id,
        email: row.toEmail,
        kind: row.kind,
        provider: row.provider,
        status: row.status,
        subject: row.subject,
        codePreview: row.codePreview,
        error: row.error,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  } catch {
    return json({ error: "Не удалось загрузить журнал писем." }, 500);
  }
}

/** Сохранить настройки почты из кабинета. */
export async function PUT(request: Request) {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  const body = await readJson(request);
  try {
    const settings = await saveMailSettings(body);
    return json({ ok: true, settings, message: "Настройки почты сохранены. Проверьте соединение и отправьте тестовое письмо." });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Не удалось сохранить настройки." }, 400);
  }
}

/** Действия: проверить соединение или отправить тестовое письмо. */
export async function POST(request: Request) {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  const body = await readJson(request);
  const action = typeof body.action === "string" ? body.action : "test";

  if (action === "check") {
    const result = await checkMailDelivery();
    return json({
      ok: result.ok,
      provider: result.provider,
      source: result.source,
      message: result.message,
      error: result.ok ? undefined : result.message,
    });
  }

  const to = typeof body.to === "string" ? body.to.trim().toLowerCase() : "";
  if (to.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ error: "Укажите корректный email." }, 400);
  try {
    const delivery = await deliverMail({
      to,
      subject: "TransPort: проверка почтовых настроек",
      text: [
        "Здравствуйте!",
        "",
        "Это тестовое письмо из кабинета владельца TransPort.",
        "Если вы его получили, отправка кодов восстановления пароля работает.",
        "",
        "Команда TransPort",
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;background:#0b1f16;color:#e8f6ee;padding:28px;border-radius:16px;max-width:520px">
        <h1 style="color:#fff;font-size:22px;margin:0 0 12px">TransPort<span style="color:#a6ff6b">.</span></h1>
        <p style="font-size:14px;line-height:1.7;color:#c6e0d1;margin:0 0 14px">Это тестовое письмо из кабинета владельца. Если вы его получили, отправка кодов восстановления пароля работает.</p>
        <p style="font-size:12px;color:#8fae9c;margin:0">Письмо отправлено из кабинета владельца TransPort.</p>
      </div>`,
      kind: "test",
    });
    return json({
      ok: true,
      provider: delivery.provider,
      status: delivery.status,
      message:
        delivery.status === "preview"
          ? "Письмо не отправлено: включён демонстрационный режим. Укажите настройки SMTP или Resend и выключите демо-режим."
          : `Тестовое письмо отправлено на ${to}. Проверьте входящие и папку «Спам».`,
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Не удалось отправить письмо." }, 503);
  }
}

/** Сброс настроек к переменным окружения/демо-режиму либо удаление записи журнала. */
export async function DELETE(request: Request) {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  const body = await readJson(request);
  try {
    if (body.scope === "settings") {
      await clearMailSettings();
      return json({ ok: true, message: "Настройки из кабинета удалены. Используются переменные окружения." });
    }
    if (body.scope === "journal") {
      await db.delete(mailMessages);
      return json({ ok: true });
    }
    if (typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id)) {
      await db.delete(mailMessages).where(eq(mailMessages.id, body.id));
      return json({ ok: true });
    }
    return json({ error: "Не указано, что удалить." }, 400);
  } catch {
    return json({ error: "Не удалось удалить данные." }, 500);
  }
}

/** Совместимость: позволяет сбросить только отметку проверки. */
export async function PATCH() {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  await recordMailCheck("ok", "Проверка выполнена вручную.");
  return json({ ok: true });
}

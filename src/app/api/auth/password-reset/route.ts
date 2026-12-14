import { randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetCodes, sessions, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  RESET_CODE_TTL_MINUTES,
  RESET_MAX_ATTEMPTS,
  resetMailMode,
  sendPasswordChangedNotice,
  sendPasswordResetCode,
} from "@/lib/reset-mail";

export const dynamic = "force-dynamic";
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const genericMessage = "Если этот email зарегистрирован, мы отправили на него код для смены пароля.";

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length") || 0) > 3000) return null;
  try {
    const raw = await request.text();
    if (raw.length > 3000) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const normalizedEmail = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
const validEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validCode = (value: unknown): value is string => typeof value === "string" && /^\d{6}$/.test(value);
const validPassword = (value: unknown): value is string => typeof value === "string" && value.length >= 12 && value.length <= 128;

type Challenge = {
  id: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
};

/** Последний неиспользованный код пользователя (для проверки и смены пароля). */
async function latestChallenge(userId: string): Promise<Challenge | null> {
  const [challenge] = await db
    .select({
      id: passwordResetCodes.id,
      codeHash: passwordResetCodes.codeHash,
      expiresAt: passwordResetCodes.expiresAt,
      attempts: passwordResetCodes.attempts,
      consumedAt: passwordResetCodes.consumedAt,
    })
    .from(passwordResetCodes)
    .where(and(eq(passwordResetCodes.userId, userId), isNull(passwordResetCodes.consumedAt)))
    .orderBy(desc(passwordResetCodes.createdAt))
    .limit(1);
  return challenge ?? null;
}

async function checkCode(userId: string, code: string) {
  const challenge = await latestChallenge(userId);
  if (!challenge) return { ok: false as const, error: "Код не найден. Запросите новый код на почту.", expired: true };
  if (challenge.expiresAt.getTime() <= Date.now()) {
    return { ok: false as const, error: "Срок действия кода истёк. Запросите новый код.", expired: true };
  }
  if (challenge.attempts >= RESET_MAX_ATTEMPTS) {
    return { ok: false as const, error: "Слишком много неверных попыток. Запросите новый код.", expired: true };
  }
  if (!(await verifyPassword(code, challenge.codeHash))) {
    await db
      .update(passwordResetCodes)
      .set({ attempts: challenge.attempts + 1 })
      .where(eq(passwordResetCodes.id, challenge.id));
    const attemptsLeft = Math.max(0, RESET_MAX_ATTEMPTS - challenge.attempts - 1);
    return {
      ok: false as const,
      error: attemptsLeft
        ? `Неверный код. Осталось попыток: ${attemptsLeft}.`
        : "Неверный код. Лимит попыток исчерпан — запросите новый код.",
      attemptsLeft,
    };
  }
  return { ok: true as const, challenge };
}

/** Шаг 1. Запрос кода на email, указанный при регистрации. */
export async function POST(request: Request) {
  const body = await readBody(request);
  const email = normalizedEmail(body?.email);
  if (!validEmail(email)) return reply({ error: "Укажите корректный email." }, 400);

  const mode = await resetMailMode();
  if (mode === "disabled") {
    return reply({ error: "Отправка писем пока не настроена. Обратитесь в поддержку площадки." }, 503);
  }

  try {
    const [user] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) {
      // Не раскрываем, существует ли аккаунт с таким адресом.
      return reply({ ok: true, message: genericMessage, delivery: mode === "preview" ? "preview" : "email" });
    }

    const hourly = await db
      .select({ createdAt: passwordResetCodes.createdAt })
      .from(passwordResetCodes)
      .where(and(eq(passwordResetCodes.userId, user.id), gt(passwordResetCodes.createdAt, new Date(Date.now() - 60 * 60 * 1000))))
      .orderBy(desc(passwordResetCodes.createdAt))
      .limit(10);
    if (hourly.length >= 3 || (hourly[0] && hourly[0].createdAt.getTime() > Date.now() - 60_000)) {
      return reply({ ok: true, message: genericMessage, delivery: mode === "preview" ? "preview" : "email" });
    }

    // Чистим просроченные коды этого пользователя, чтобы таблица не разрасталась.
    await db
      .delete(passwordResetCodes)
      .where(and(eq(passwordResetCodes.userId, user.id), lt(passwordResetCodes.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))));

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const [challenge] = await db
      .insert(passwordResetCodes)
      .values({
        userId: user.id,
        codeHash: await hashPassword(code),
        expiresAt: new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60_000),
      })
      .returning({ id: passwordResetCodes.id });

    try {
      const delivery = await sendPasswordResetCode(user.email, code, user.id);
      return reply({
        ok: true,
        message: genericMessage,
        delivery: delivery.status === "preview" ? "preview" : "email",
        email: user.email,
        expiresInMinutes: RESET_CODE_TTL_MINUTES,
        // В демонстрационном режиме почтовый провайдер ещё не подключён,
        // поэтому код показывается прямо в интерфейсе.
        previewCode: delivery.codePreview || undefined,
      });
    } catch (error) {
      await db.delete(passwordResetCodes).where(eq(passwordResetCodes.id, challenge.id));
      return reply({ error: error instanceof Error ? error.message : "Не удалось отправить письмо." }, 503);
    }
  } catch {
    return reply({ error: "Не удалось обработать запрос. Попробуйте позже." }, 503);
  }
}

/** Шаг 2. Проверка кода. Пароль ещё не меняется — только подтверждаем код. */
export async function PATCH(request: Request) {
  const body = await readBody(request);
  const email = normalizedEmail(body?.email);
  const code = body?.code;
  if (!validEmail(email) || !validCode(code)) {
    return reply({ error: "Укажите email и шестизначный код из письма." }, 400);
  }
  try {
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) return reply({ error: "Код не найден. Запросите новый код на почту." }, 400);
    const result = await checkCode(user.id, code);
    if (!result.ok) return reply({ error: result.error, attemptsLeft: "attemptsLeft" in result ? result.attemptsLeft : undefined }, 400);
    return reply({ ok: true, verified: true, message: "Код подтверждён. Придумайте новый пароль." });
  } catch {
    return reply({ error: "Не удалось проверить код. Попробуйте позже." }, 503);
  }
}

/** Шаг 3. Новый пароль (с подтверждением) по проверенному коду. */
export async function PUT(request: Request) {
  const body = await readBody(request);
  const email = normalizedEmail(body?.email);
  const code = body?.code;
  const password = body?.password;
  const confirm = body?.confirm;
  if (!validEmail(email) || !validCode(code) || !validPassword(password)) {
    return reply({ error: "Проверьте email, шестизначный код и новый пароль от 12 символов." }, 400);
  }
  if (confirm !== undefined && confirm !== password) {
    return reply({ error: "Пароли не совпадают." }, 400);
  }
  try {
    const [user] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) return reply({ error: "Код не найден. Запросите новый код на почту." }, 400);

    const passwordHash = await hashPassword(password);
    const changed = await db.transaction(async (tx) => {
      const [challenge] = await tx
        .select()
        .from(passwordResetCodes)
        .where(and(eq(passwordResetCodes.userId, user.id), isNull(passwordResetCodes.consumedAt)))
        .orderBy(desc(passwordResetCodes.createdAt))
        .limit(1)
        .for("update");
      if (!challenge || challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= RESET_MAX_ATTEMPTS) {
        return false;
      }
      if (!(await verifyPassword(code, challenge.codeHash))) {
        await tx
          .update(passwordResetCodes)
          .set({ attempts: challenge.attempts + 1 })
          .where(eq(passwordResetCodes.id, challenge.id));
        return false;
      }
      await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
      await tx
        .update(passwordResetCodes)
        .set({ consumedAt: new Date() })
        .where(and(eq(passwordResetCodes.userId, user.id), isNull(passwordResetCodes.consumedAt)));
      // Все прежние сеансы сбрасываются: старый пароль больше не действует нигде.
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
      return true;
    });

    if (!changed) return reply({ error: "Код неверный, просрочен или лимит попыток исчерпан. Запросите новый код." }, 400);
    await sendPasswordChangedNotice(user.email, user.id);
    return reply({ ok: true, message: "Пароль изменён. Войдите с новым паролем." });
  } catch {
    return reply({ error: "Не удалось изменить пароль. Попробуйте позже." }, 503);
  }
}

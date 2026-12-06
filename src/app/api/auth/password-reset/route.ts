import { randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetCodes, sessions, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { resetMailConfigured, sendPasswordResetCode } from "@/lib/reset-mail";

export const dynamic = "force-dynamic";
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const generic = { ok: true, message: "Если этот email зарегистрирован, мы отправили код для смены пароля." };

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length") || 0) > 3000) return null;
  try {
    const raw = await request.text();
    if (raw.length > 3000) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return null; }
}

const normalizedEmail = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";
const validEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Request a code. Responses must not disclose whether the email exists. */
export async function POST(request: Request) {
  const body = await readBody(request);
  const email = normalizedEmail(body?.email);
  if (!validEmail(email)) return reply({ error: "Укажите корректный email." }, 400);
  if (!resetMailConfigured()) return reply({ error: "Отправка кодов пока не подключена. Попробуйте позже." }, 503);

  try {
    const [user] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) return reply(generic);

    const recent = await db.select({ createdAt: passwordResetCodes.createdAt })
      .from(passwordResetCodes)
      .where(and(eq(passwordResetCodes.userId, user.id), gt(passwordResetCodes.createdAt, new Date(Date.now() - 60 * 60 * 1000))))
      .orderBy(desc(passwordResetCodes.createdAt)).limit(3);
    if (recent.length >= 3 || (recent[0] && recent[0].createdAt.getTime() > Date.now() - 60_000)) return reply(generic);

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const [challenge] = await db.insert(passwordResetCodes).values({
      userId: user.id,
      codeHash: await hashPassword(code),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    }).returning({ id: passwordResetCodes.id });
    try {
      await sendPasswordResetCode(user.email, code);
    } catch {
      await db.delete(passwordResetCodes).where(eq(passwordResetCodes.id, challenge.id));
      return reply({ error: "Не удалось отправить письмо. Попробуйте позже." }, 503);
    }
    return reply(generic);
  } catch {
    return reply({ error: "Не удалось обработать запрос. Попробуйте позже." }, 503);
  }
}

/** Consume the code once and revoke all previously issued sessions. */
export async function PUT(request: Request) {
  const body = await readBody(request);
  const email = normalizedEmail(body?.email);
  const code = body?.code;
  const password = body?.password;
  if (!validEmail(email) || typeof code !== "string" || !/^\d{6}$/.test(code) || typeof password !== "string" || password.length < 12 || password.length > 128) {
    return reply({ error: "Проверьте email, шестизначный код и новый пароль от 12 символов." }, 400);
  }
  try {
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) return reply({ error: "Неверный или просроченный код." }, 400);
    const [latest] = await db.select({ id: passwordResetCodes.id }).from(passwordResetCodes)
      .where(and(eq(passwordResetCodes.userId, user.id), isNull(passwordResetCodes.consumedAt)))
      .orderBy(desc(passwordResetCodes.createdAt)).limit(1);
    if (!latest) return reply({ error: "Неверный или просроченный код." }, 400);

    const changed = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM password_reset_codes WHERE id = ${latest.id} FOR UPDATE`);
      const [challenge] = await tx.select().from(passwordResetCodes).where(eq(passwordResetCodes.id, latest.id)).limit(1);
      if (!challenge || challenge.consumedAt || challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= 5) return false;
      if (!await verifyPassword(code, challenge.codeHash)) {
        await tx.update(passwordResetCodes).set({ attempts: challenge.attempts + 1 }).where(eq(passwordResetCodes.id, challenge.id));
        return false;
      }
      await tx.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, user.id));
      await tx.update(passwordResetCodes).set({ consumedAt: new Date() }).where(eq(passwordResetCodes.userId, user.id));
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
      return true;
    });
    if (!changed) return reply({ error: "Неверный или просроченный код." }, 400);
    return reply({ ok: true, message: "Пароль изменён. Войдите с новым паролем." });
  } catch {
    return reply({ error: "Не удалось изменить пароль. Попробуйте позже." }, 503);
  }
}

import { createHash, randomBytes, randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { after } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { passwordResetCodes, sessions, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  RESET_CODE_LENGTH,
  RESET_CODE_MINUTES,
  RESET_GRANT_EXPIRED,
  RESET_GRANT_MINUTES,
  RESET_MAX_ATTEMPTS,
  RESET_MAX_EMAILS_PER_HOUR,
  RESET_PASSWORD_MAX_LENGTH,
  RESET_PASSWORD_MIN_LENGTH,
  RESET_RESEND_SECONDS,
} from "@/lib/password-reset-policy";
import { resetMailConfigured, sendPasswordChangedNotice, sendPasswordResetCode } from "@/lib/reset-mail";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const invalidCode = { error: "Неверный или просроченный код. Проверьте его или запросите новый." };
const expiredGrant = { code: RESET_GRANT_EXPIRED, error: "Подтверждение больше не действует. Запросите новый код." };
const grantCookie = "tp_password_reset";
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/auth/password-reset",
};
const tokenDigest = (token: string) => createHash("sha256").update(token).digest("hex");
const codePattern = new RegExp(`^[0-9]{${RESET_CODE_LENGTH}}$`);
const decoyHash = `scrypt$${randomBytes(16).toString("base64url")}$${randomBytes(64).toString("base64url")}`;
const maxBodyBytes = 4096;

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json" ||
      Number(request.headers.get("content-length") || 0) > maxBodyBytes || !request.body) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBodyBytes);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    const value: unknown = JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

function readEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ? email : null;
}

function readGrant(value: string | undefined) {
  const parts = value?.match(/^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([\w-]{43})$/);
  return parts ? { id: parts[1], hash: tokenDigest(parts[2]) } : null;
}

type Grant = NonNullable<ReturnType<typeof readGrant>>;
const activeGrant = (grant: Grant, now = new Date()) => and(
  eq(passwordResetCodes.id, grant.id),
  eq(passwordResetCodes.resetTokenHash, grant.hash),
  isNull(passwordResetCodes.consumedAt),
  gt(passwordResetCodes.expiresAt, now),
);
const closeChallenge = (now: Date) => ({ consumedAt: now, codeHash: "", resetTokenHash: null });

export async function GET() {
  const grant = readGrant((await cookies()).get(grantCookie)?.value);
  if (!grant) return reply({ flowId: null });
  try {
    const [challenge] = await db.select({ id: passwordResetCodes.id }).from(passwordResetCodes).where(activeGrant(grant)).limit(1);
    return reply({ flowId: challenge?.id ?? null });
  } catch {
    return reply({ error: "Не удалось проверить подтверждение. Попробуйте позже." }, 503);
  }
}

/** Send only to the address saved at registration, without disclosing whether it exists. */
export async function POST(request: Request) {
  const email = readEmail((await readBody(request))?.email);
  if (!email) return reply({ error: "Укажите корректный email." }, 400);
  if (!resetMailConfigured()) return reply({ error: "Отправка кодов временно недоступна. Попробуйте позже." }, 503);

  after(async () => {
    try {
      const code = randomInt(10 ** RESET_CODE_LENGTH).toString().padStart(RESET_CODE_LENGTH, "0");
      const delivery = await db.transaction(async (tx) => {
        // Serialize issuance, verification and password changes for this account.
        const [user] = await tx.select({ id: users.id, email: users.email }).from(users)
          .where(eq(users.email, email)).limit(1).for("update");
        if (!user) return null;

        const now = new Date();
        const recent = await tx.select({ createdAt: passwordResetCodes.createdAt }).from(passwordResetCodes)
          .where(and(eq(passwordResetCodes.userId, user.id), gt(passwordResetCodes.createdAt, new Date(now.getTime() - 3_600_000))))
          .orderBy(desc(passwordResetCodes.createdAt)).limit(RESET_MAX_EMAILS_PER_HOUR);
        if (recent.length >= RESET_MAX_EMAILS_PER_HOUR ||
            (recent[0] && now.getTime() - recent[0].createdAt.getTime() < RESET_RESEND_SECONDS * 1000)) return null;

        // A new request supersedes old codes, but cannot cancel an already verified grant.
        await tx.update(passwordResetCodes).set(closeChallenge(now)).where(and(
          eq(passwordResetCodes.userId, user.id),
          isNull(passwordResetCodes.consumedAt),
          isNull(passwordResetCodes.resetTokenHash),
        ));
        const [challenge] = await tx.insert(passwordResetCodes).values({
          userId: user.id,
          codeHash: await hashPassword(code),
          createdAt: now,
          expiresAt: new Date(now.getTime() + RESET_CODE_MINUTES * 60_000),
        }).returning({ id: passwordResetCodes.id });
        return { id: challenge.id, email: user.email };
      });
      if (!delivery) return;

      try {
        await sendPasswordResetCode(delivery.email, code);
      } catch {
        console.error("[password-reset] SMTP delivery failed for a recovery email.");
        await db.update(passwordResetCodes).set(closeChallenge(new Date())).where(and(
          eq(passwordResetCodes.id, delivery.id),
          isNull(passwordResetCodes.resetTokenHash),
          isNull(passwordResetCodes.consumedAt),
        ));
      }
    } catch {
      console.error("[password-reset] Could not process a recovery email request.");
    }
  });

  return reply({ ok: true, retryAfterSeconds: RESET_RESEND_SECONDS }, 202);
}

/** Exchange the code exactly once for a short-lived, reset-only cookie. */
export async function PATCH(request: Request) {
  const body = await readBody(request);
  const email = readEmail(body?.email);
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!email || !codePattern.test(code)) return reply({ error: `Введите ${RESET_CODE_LENGTH} цифр из письма.` }, 400);

  try {
    const token = randomBytes(32).toString("base64url");
    const verification = await db.transaction(async (tx) => {
      const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1).for("update");
      const challenge = user ? (await tx.select().from(passwordResetCodes).where(and(
        eq(passwordResetCodes.userId, user.id),
        isNull(passwordResetCodes.consumedAt),
        isNull(passwordResetCodes.resetTokenHash),
      )).orderBy(desc(passwordResetCodes.createdAt)).limit(1))[0] : undefined;
      if (!challenge || challenge.attempts >= RESET_MAX_ATTEMPTS || challenge.expiresAt.getTime() <= Date.now()) return null;

      const matches = await verifyPassword(code, challenge.codeHash);
      if (challenge.expiresAt.getTime() <= Date.now()) return { flowId: null };
      if (!matches) {
        const attempts = challenge.attempts + 1;
        await tx.update(passwordResetCodes).set({
          attempts,
          ...(attempts === RESET_MAX_ATTEMPTS ? closeChallenge(new Date()) : {}),
        }).where(eq(passwordResetCodes.id, challenge.id));
        return { flowId: null };
      }
      await tx.update(passwordResetCodes).set({
        codeHash: "",
        resetTokenHash: tokenDigest(token),
        expiresAt: new Date(Date.now() + RESET_GRANT_MINUTES * 60_000),
      }).where(eq(passwordResetCodes.id, challenge.id));
      return { flowId: challenge.id };
    });

    // Keep comparable verification work when there is no usable code, outside the transaction.
    if (!verification) await verifyPassword(code, decoyHash);
    const flowId = verification?.flowId;
    if (!flowId) return reply(invalidCode, 400);
    (await cookies()).set(grantCookie, `${flowId}.${token}`, { ...cookieOptions, maxAge: RESET_GRANT_MINUTES * 60 });
    return reply({ flowId });
  } catch {
    return reply({ error: "Не удалось проверить код. Попробуйте позже." }, 503);
  }
}

/** Consume the verified grant and revoke old sessions in the same transaction. */
export async function PUT(request: Request) {
  const body = await readBody(request);
  const jar = await cookies();
  const grant = readGrant(jar.get(grantCookie)?.value);
  if (!grant || body?.flowId !== grant.id) return reply(expiredGrant, 410);
  const password = body.password;
  if (typeof password !== "string" || password.length < RESET_PASSWORD_MIN_LENGTH || password.length > RESET_PASSWORD_MAX_LENGTH) {
    return reply({ error: `Введите пароль длиной от ${RESET_PASSWORD_MIN_LENGTH} до ${RESET_PASSWORD_MAX_LENGTH} символов.` }, 400);
  }
  if (password !== body.confirmPassword) return reply({ error: "Пароли не совпадают." }, 400);

  try {
    const [candidate] = await db.select({ userId: passwordResetCodes.userId }).from(passwordResetCodes).where(activeGrant(grant)).limit(1);
    if (!candidate) return reply(expiredGrant, 410);
    const passwordHash = await hashPassword(password);
    const user = await db.transaction(async (tx) => {
      const [account] = await tx.select({ id: users.id, email: users.email }).from(users)
        .where(eq(users.id, candidate.userId)).limit(1).for("update");
      if (!account) return null;

      const now = new Date();
      const [consumed] = await tx.update(passwordResetCodes).set(closeChallenge(now))
        .where(activeGrant(grant, now)).returning({ id: passwordResetCodes.id });
      if (!consumed) return null;
      await tx.update(users).set({ passwordHash }).where(eq(users.id, account.id));
      await tx.update(passwordResetCodes).set(closeChallenge(now)).where(and(
        eq(passwordResetCodes.userId, account.id), isNull(passwordResetCodes.consumedAt),
      ));
      await tx.delete(sessions).where(eq(sessions.userId, account.id));
      return account;
    });
    if (!user) return reply(expiredGrant, 410);
    jar.set(grantCookie, "", { ...cookieOptions, maxAge: 0 });

    if (resetMailConfigured()) {
      after(async () => {
        try { await sendPasswordChangedNotice(user.email); }
        catch { console.error("[password-reset] SMTP delivery failed for a password change notice."); }
      });
    }
    return reply({ ok: true });
  } catch {
    return reply({ error: "Не удалось сохранить новый пароль. Попробуйте позже." }, 503);
  }
}

export async function DELETE(request: Request) {
  const body = await readBody(request);
  const jar = await cookies();
  const grant = readGrant(jar.get(grantCookie)?.value);
  if (!grant || body?.flowId !== grant.id) return reply({ ok: true });
  try {
    await db.update(passwordResetCodes).set(closeChallenge(new Date())).where(activeGrant(grant));
    jar.set(grantCookie, "", { ...cookieOptions, maxAge: 0 });
    return reply({ ok: true });
  } catch {
    return reply({ error: "Не удалось начать восстановление заново. Попробуйте позже." }, 503);
  }
}

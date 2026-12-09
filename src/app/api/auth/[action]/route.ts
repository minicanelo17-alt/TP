import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  createSession,
  endSession,
  getCurrentUser,
  hashPassword,
  toPublicUser,
  verifyPassword,
} from "@/lib/auth";
import { hasConsent, recordConsent } from "@/lib/consent";
import { CONSENT_ERROR } from "@/lib/consent-shared";

export const dynamic = "force-dynamic";

const response = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function parseBody(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 10_000) return null;
  try {
    const raw = await request.text();
    return raw.length <= 10_000 ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  if ((await params).action !== "me") return response({ error: "Не найдено." }, 404);
  try {
    return response({ user: await getCurrentUser() });
  } catch {
    return response({ error: "Не удалось получить профиль." }, 500);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  const { action } = await params;
  if (action === "logout") {
    try {
      await endSession();
      return response({ ok: true });
    } catch {
      return response({ error: "Не удалось завершить сеанс." }, 500);
    }
  }
  if (action !== "register" && action !== "login") {
    return response({ error: "Не найдено." }, 404);
  }

  const body = await parseBody(request);
  if (!body || typeof body.email !== "string" || typeof body.password !== "string") {
    return response({ error: "Проверьте заполнение формы." }, 400);
  }
  const email = body.email.trim().toLowerCase();
  const password = body.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response({ error: "Укажите корректный email." }, 400);
  }

  if (action === "register") {
    const role = body.role;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const companyName = typeof body.companyName === "string" ? body.companyName.trim() : "";
    const inn = typeof body.inn === "string" ? body.inn.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!hasConsent(body)) return response({ error: CONSENT_ERROR }, 400);
    if (role !== "customer" && role !== "carrier") {
      return response({ error: "Выберите роль: заказчик или перевозчик." }, 400);
    }
    if (name.length < 2 || name.length > 100) {
      return response({ error: "Укажите имя от 2 до 100 символов." }, 400);
    }
    if (password.length < 12 || password.length > 128) {
      return response({ error: "Пароль должен содержать от 12 до 128 символов." }, 400);
    }
    if (companyName.length > 150) {
      return response({ error: "Название компании не должно превышать 150 символов." }, 400);
    }
    if (inn && !/^(\d{10}|\d{12})$/.test(inn)) {
      return response({ error: "ИНН должен содержать 10 или 12 цифр." }, 400);
    }
    if (phone.length > 40) return response({ error: "Укажите корректный телефон." }, 400);

    try {
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing) return response({ error: "Аккаунт с таким email уже существует." }, 409);
      const [user] = await db.insert(users).values({
        role,
        name,
        email,
        passwordHash: await hashPassword(password),
        companyName: role === "carrier" ? companyName || null : null,
        inn: role === "carrier" ? inn || null : null,
        phone: phone || null,
      }).returning();
      await recordConsent(request, "register", { userId: user.id, email });
      await createSession(user.id);
      return response({ user: toPublicUser(user) }, 201);
    } catch (error) {
      const pgError = error as { code?: string; cause?: { code?: string } };
      if (pgError.code === "23505" || pgError.cause?.code === "23505") {
        return response({ error: "Аккаунт с таким email уже существует." }, 409);
      }
      return response({ error: "Не удалось создать аккаунт. Попробуйте ещё раз." }, 500);
    }
  }

  try {
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return response({ error: "Неверный email или пароль." }, 401);
    }
    await createSession(user.id);
    return response({ user: toPublicUser(user) });
  } catch {
    return response({ error: "Не удалось войти. Попробуйте позже." }, 500);
  }
}

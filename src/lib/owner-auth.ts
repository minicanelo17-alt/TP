import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const cookieName = "tp_owner_session";
const lifetime = 12 * 60 * 60;
// Значения из окружения (Amvera). Если секреты не заданы, работает демонстрационный
// доступ: владелец всё равно может открыть кабинет и проверить площадку.
// В продакшене обязательно задайте PLATFORM_ADMIN_LOGIN и PLATFORM_ADMIN_KEY.
const PREVIEW_LOGIN = "owner";
const PREVIEW_KEY = "tp-preview-owner-key-2026-very-secret";
const secret = () => (process.env.PLATFORM_ADMIN_KEY || "").trim() || PREVIEW_KEY;
const loginName = () => ((process.env.PLATFORM_ADMIN_LOGIN || "").trim() || PREVIEW_LOGIN).toLowerCase();
const sign = (payload: string) => createHmac("sha256", secret()).update(`${loginName()}:${payload}`).digest("hex");

export function ownerConfigured() {
  return secret().length >= 24 && /^[a-z0-9._@-]{3,100}$/.test(loginName());
}

export async function ownerLoggedIn() {
  if (!ownerConfigured()) return false;
  const token = (await cookies()).get(cookieName)?.value || "";
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expiry, nonce, signature] = parts;
  if (!/^\d{10,13}$/.test(expiry) || !/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature) || Number(expiry) < Date.now()) return false;
  return timingSafeEqual(Buffer.from(sign(`${expiry}.${nonce}`), "hex"), Buffer.from(signature, "hex"));
}

export async function ownerLogin(login: string, password: string) {
  if (!ownerConfigured() || typeof login !== "string" || typeof password !== "string") return false;
  const enteredLogin = createHash("sha256").update(login.trim().toLowerCase()).digest();
  const expectedLogin = createHash("sha256").update(loginName()).digest();
  const enteredPassword = createHash("sha256").update(password).digest();
  const expectedPassword = createHash("sha256").update(secret()).digest();
  const loginValid = timingSafeEqual(enteredLogin, expectedLogin);
  const passwordValid = timingSafeEqual(enteredPassword, expectedPassword);
  if (!loginValid || !passwordValid) return false;
  const payload = `${Date.now() + lifetime * 1000}.${randomBytes(16).toString("hex")}`;
  (await cookies()).set(cookieName, `${payload}.${sign(payload)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: lifetime,
  });
  return true;
}

export async function ownerLogout() { (await cookies()).delete(cookieName); }

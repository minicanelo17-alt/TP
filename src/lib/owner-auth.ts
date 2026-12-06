import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const cookieName = "tp_owner_session";
const lifetime = 12 * 60 * 60;
const secret = () => process.env.PLATFORM_ADMIN_KEY || "";
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("hex");

export function ownerConfigured() { return secret().length >= 24; }

export async function ownerLoggedIn() {
  if (!ownerConfigured()) return false;
  const token = (await cookies()).get(cookieName)?.value || "";
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expiry, nonce, signature] = parts;
  if (!/^\d{10,13}$/.test(expiry) || !/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature) || Number(expiry) < Date.now()) return false;
  return timingSafeEqual(Buffer.from(sign(`${expiry}.${nonce}`), "hex"), Buffer.from(signature, "hex"));
}

export async function ownerLogin(key: string) {
  if (!ownerConfigured() || typeof key !== "string") return false;
  const given = createHash("sha256").update(key).digest();
  const expected = createHash("sha256").update(secret()).digest();
  if (!timingSafeEqual(given, expected)) return false;
  const payload = `${Date.now() + lifetime * 1000}.${randomBytes(16).toString("hex")}`;
  (await cookies()).set(cookieName, `${payload}.${sign(payload)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: lifetime,
  });
  return true;
}

export async function ownerLogout() { (await cookies()).delete(cookieName); }

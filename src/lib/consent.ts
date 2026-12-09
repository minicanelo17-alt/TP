import { db } from "@/db";
import { userConsents } from "@/db/schema";
import { CONSENT_FIELDS, CONSENT_VERSION } from "@/lib/consent-shared";

type Context = (typeof userConsents.$inferInsert)["context"];
const checked = (value: unknown) => value === true || value === "on" || value === "true";

/** Both mandatory consents must be explicitly given in the submitted form. */
export function hasConsent(fields: Record<string, unknown> | null | undefined) {
  return Boolean(fields && checked(fields[CONSENT_FIELDS.personalData]) && checked(fields[CONSENT_FIELDS.policy]));
}
export const hasPublicationConsent = (fields: Record<string, unknown> | null | undefined) =>
  Boolean(fields && checked(fields[CONSENT_FIELDS.publication]));

/** Store proof of consent. Never blocks the main action if logging fails. */
export async function recordConsent(request: Request, context: Context, who: { userId?: string | null; email?: string | null }, extra: string[] = []) {
  try {
    await db.insert(userConsents).values({
      userId: who.userId || null,
      email: who.email?.trim().toLowerCase().slice(0, 254) || null,
      documents: ["personal_data_consent", "privacy_policy", ...extra],
      version: CONSENT_VERSION,
      context,
      userAgent: request.headers.get("user-agent")?.slice(0, 300) || null,
    });
  } catch {
    console.error("[consent] Could not store a consent record.");
  }
}

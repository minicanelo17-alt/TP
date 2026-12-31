import { addSupportTicket } from "@/lib/platform-store";
import { getCurrentUser } from "@/lib/auth";
import { hasConsent, recordConsent } from "@/lib/consent";
import { CONSENT_ERROR } from "@/lib/consent-shared";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 10_000) return json({ error: "Слишком большой запрос." }, 413);
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (!hasConsent(body)) return json({ error: CONSENT_ERROR }, 400);
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 3000) : "";
    const email = typeof body.email === "string" ? body.email.trim().slice(0, 200) : "";
    if (!/^[^\s@,;<>:"\\()]+@[^\s@,;<>:"\\()]+\.[^\s@,;<>:"\\()]+$/.test(email) || String(body.email).trim().length > 200) return json({error:"Укажите корректный email для ответа."},400);
    if (!message) return json({ error: "Опишите вопрос." }, 400);
    const ticket = await addSupportTicket(email, message);
    const me = await getCurrentUser().catch(() => null);
    await recordConsent(request, "support", { userId: me?.id, email: email || me?.email });
    return json({ id: ticket.id });
  } catch {
    return json({ error: "Не удалось отправить обращение." }, 500);
  }
}

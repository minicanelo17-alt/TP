import { addSupportTicket } from "@/lib/platform-store";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 10_000) return json({ error: "Слишком большой запрос." }, 413);
    const body = JSON.parse(raw) as { email?: unknown; message?: unknown };
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 3000) : "";
    const email = typeof body.email === "string" ? body.email.trim().slice(0, 200) : "";
    if (!message) return json({ error: "Опишите вопрос." }, 400);
    const ticket = await addSupportTicket(email, message);
    return json({ id: ticket.id });
  } catch {
    return json({ error: "Не удалось отправить обращение." }, 500);
  }
}

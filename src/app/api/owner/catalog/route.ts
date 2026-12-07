import { getShared, saveShared } from "@/lib/platform-store";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const json = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  const state = await getShared();
  const entries = state.carriers.map((entry) => ({
    id: entry.id,
    name: entry.name,
    model: String(entry.model ?? ""),
    image: String(entry.image ?? ""),
    hidden: entry.status !== "active",
    demo: Boolean(entry.demo),
  }));
  return json({ entries });
}

export async function DELETE(request: Request) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const { id } = await request.json();
    if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Неверная компания." }, 400);
    const state = await getShared();
    const carrier = state.carriers.find((c) => c.id === id);
    if (!carrier) return json({ error: "Компания не найдена." }, 404);
    carrier.status = "hidden";
    await saveShared(state);
    return json({ ok: true });
  } catch { return json({ error: "Не удалось удалить компанию." }, 400); }
}

import { adminSlice, applyAdminPut, getShared } from "@/lib/platform-store";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const MAX_BODY = 30_000_000;

export async function GET() {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    return json(adminSlice(await getShared()));
  } catch {
    return json({ error: "Не удалось загрузить данные площадки." }, 500);
  }
}

export async function PUT(request: Request) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: "Слишком большой запрос." }, 413);
    const body: unknown = JSON.parse(raw);
    if (!body || typeof body !== "object") return json({ error: "Проверьте данные." }, 400);
    const saved = await applyAdminPut(body as Record<string, unknown>);
    return json(adminSlice(saved));
  } catch (cause) {
    const message = cause instanceof Error && cause.message.startsWith("Проверьте") ? cause.message : "Не удалось сохранить изменения.";
    return json({ error: message }, message === "Не удалось сохранить изменения." ? 500 : 400);
  }
}

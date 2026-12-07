import { getShared } from "@/lib/platform-store";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const state = await getShared();
    return json({ tickets: state.tickets });
  } catch {
    return json({ error: "Не удалось загрузить обращения." }, 500);
  }
}

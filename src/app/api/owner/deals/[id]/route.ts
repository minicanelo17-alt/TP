import { ownerLoggedIn } from "@/lib/owner-auth";
import { withConversation } from "@/lib/order-chat";
import { ownerDealDetail } from "@/lib/owner-deals";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Full conversation of one deal (messages, invoices, file links) for the owner. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Неверная сделка." }, 400);
  try {
    const order = await ownerDealDetail(id);
    if (!order) return json({ error: "Сделка не найдена." }, 404);
    const [deal] = await withConversation([order]);
    return json({ deal });
  } catch {
    return json({ error: "Не удалось загрузить сделку." }, 500);
  }
}

import { ownerLoggedIn } from "@/lib/owner-auth";
import {
  grantFreeSubscription,
  listCarriersWithSubscriptions,
  revokeCarrierSubscription,
} from "@/lib/carrier-billing";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  try {
    const carriers = await listCarriersWithSubscriptions();
    return json({ carriers });
  } catch {
    return json({ error: "Не удалось загрузить список перевозчиков." }, 500);
  }
}

export async function POST(request: Request) {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const userId = typeof body.userId === "string" ? body.userId : "";
    const months = Number(body.months) || 3;
    const note = typeof body.note === "string" ? body.note : undefined;

    if (!/^[0-9a-f-]{36}$/i.test(userId)) {
      return json({ error: "Неверный идентификатор перевозчика." }, 400);
    }

    const result = await grantFreeSubscription(userId, months, note);
    return json({
      message: `Бесплатная подписка на ${months} мес. успешно предоставлена!`,
      ...result,
    });
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "Не удалось выдать подписку." },
      400,
    );
  }
}

export async function DELETE(request: Request) {
  if (!(await ownerLoggedIn())) return json({ error: "Войдите как владелец." }, 401);
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const userId = typeof body.userId === "string" ? body.userId : "";
    if (!/^[0-9a-f-]{36}$/i.test(userId)) {
      return json({ error: "Неверный идентификатор перевозчика." }, 400);
    }
    await revokeCarrierSubscription(userId);
    return json({ ok: true, message: "Подписка перевозчика аннулирована." });
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "Не удалось аннулировать подписку." },
      400,
    );
  }
}

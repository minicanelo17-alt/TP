import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { carrierPayments, carrierProfiles, users } from "@/db/schema";
import { grantFreePeriod, revokeGrant } from "@/lib/carrier-billing";
import { ownerLoggedIn } from "@/lib/owner-auth";
import { isPlan } from "@/lib/plans";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** All registered carriers with their subscription state and history. */
export async function GET() {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  try {
    const carriers = await db.select({ id: users.id, name: users.name, email: users.email, inn: users.inn, companyName: users.companyName, createdAt: users.createdAt })
      .from(users).where(eq(users.role, "carrier")).orderBy(desc(users.createdAt)).limit(500);
    const ids = carriers.map((c) => c.id);
    const [profiles, payments] = ids.length ? await Promise.all([
      db.select({ userId: carrierProfiles.userId, companyName: carrierProfiles.companyName, inn: carrierProfiles.inn, status: carrierProfiles.status })
        .from(carrierProfiles).where(inArray(carrierProfiles.userId, ids)),
      db.select().from(carrierPayments).where(inArray(carrierPayments.userId, ids)).orderBy(desc(carrierPayments.createdAt)),
    ]) : [[], []];
    const now = Date.now();
    return json({
      carriers: carriers.map((c) => {
        const profile = profiles.find((p) => p.userId === c.id);
        const own = payments.filter((p) => p.userId === c.id);
        const ok = own.filter((p) => p.status === "succeeded");
        const activeUntil = ok.reduce<Date | null>((max, p) => (p.periodEndsAt && p.periodEndsAt.getTime() > now && (!max || p.periodEndsAt > max) ? p.periodEndsAt : max), null);
        const waitingMonths = ok.filter((p) => !p.periodStartsAt).reduce((sum, p) => sum + p.periodMonths, 0);
        return {
          userId: c.id,
          companyName: profile?.companyName || c.companyName || c.name,
          contactName: c.name,
          email: c.email,
          inn: profile?.inn || c.inn || "",
          profileStatus: profile?.status ?? "none",
          registeredAt: c.createdAt.toISOString(),
          activeUntil: activeUntil?.toISOString() ?? null,
          waitingMonths,
          history: own.map((p) => ({
            id: p.id, source: p.source, plan: p.plan, status: p.status, months: p.periodMonths, amountRub: p.amountKopecks / 100,
            note: p.grantNote, paidAt: p.paidAt?.toISOString() ?? null,
            startsAt: p.periodStartsAt?.toISOString() ?? null, endsAt: p.periodEndsAt?.toISOString() ?? null,
          })),
        };
      }),
    });
  } catch {
    return json({ error: "Не удалось загрузить подписки." }, 500);
  }
}

export async function POST(request: Request) {
  if (!await ownerLoggedIn()) return json({ error: "Войдите как владелец." }, 401);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 2000) return json({ error: "Слишком большой запрос." }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Некорректные данные." }, 400); }
  try {
    if (body.action === "grant") {
      const userId = typeof body.userId === "string" ? body.userId : "";
      const months = Number(body.months);
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) || null : null;
      if (!/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: "Выберите перевозчика." }, 400);
      if (!Number.isInteger(months) || months < 1 || months > 24) return json({ error: "Срок — от 1 до 24 месяцев." }, 400);
      const created = await grantFreePeriod(userId, months, note, isPlan(body.plan) ? body.plan : "business");
      return json({ ok: true, startsAt: created.periodStartsAt?.toISOString() ?? null, endsAt: created.periodEndsAt?.toISOString() ?? null });
    }
    if (body.action === "revoke") {
      const id = typeof body.paymentId === "string" ? body.paymentId : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Неверная запись." }, 400);
      if (!await revokeGrant(id)) return json({ error: "Отменить можно только действующий период, выданный владельцем." }, 409);
      return json({ ok: true });
    }
    return json({ error: "Неизвестное действие." }, 400);
  } catch (cause) {
    return json({ error: cause instanceof Error && cause.message === "Перевозчик не найден." ? cause.message : "Не удалось выполнить действие." }, 500);
  }
}

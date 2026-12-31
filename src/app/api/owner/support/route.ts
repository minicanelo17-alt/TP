import { pool } from "@/db";
import { ownerLoggedIn } from "@/lib/owner-auth";
import { supportSender, sendAccountMail } from "@/lib/reset-mail";

export const dynamic = "force-dynamic";
const json = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => json({ error }, status);
const denied = () => fail("Войдите как владелец.", 401);
const conflict = () =>
  fail("Обращение изменилось или отправка ещё идёт. Обновите список.", 409);
const valid = (address: string) =>
  /^[^\s@,;<>:"\\()]+@[^\s@,;<>:"\\()]+\.[^\s@,;<>:"\\()]+$/.test(address);
export async function GET() {
  if (!(await ownerLoggedIn())) return denied();
  const result = await pool.query(
    `SELECT t.*, coalesce((SELECT json_agg(json_build_object('id',a.id,'body',a.body,'time',a.created_at,'state',CASE WHEN a.state='sending' AND a.created_at<now()-interval '5 minutes' THEN 'unknown' ELSE a.state END) ORDER BY a.id) FROM support_answers a WHERE a.ticket=t.id),'[]') answers FROM support_inbox t ORDER BY t.created_at DESC,t.id DESC`,
  );
  return json({
    sender: supportSender(),
    tickets: result.rows.map((t) => ({ ...t, canReply: valid(t.email) })),
  });
}
export async function POST(req: Request) {
  if (!(await ownerLoggedIn())) return denied();
  if (
    !req.headers.get("content-type")?.includes("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("Запрос отклонён", 403);
  const raw = await req.text();
  if (raw.length > 15000) return fail("Слишком длинное сообщение", 413);
  const b = await Promise.resolve()
    .then(() => JSON.parse(raw))
    .catch(() => null);
  if (
    !b ||
    ![b.id, b.version].every(
      (n) => Number.isInteger(n) && n >= 0 && n < 2147483647,
    )
  )
    return fail("Проверьте номер обращения.");
  const { action, id, version } = b;
  const ready = `id=$1 AND version=$2 AND NOT EXISTS(SELECT 1 FROM support_answers WHERE ticket=$1 AND state='sending' AND created_at>=now()-interval '5 minutes')`;
  if (action === "archive" || action === "restore" || action === "delete") {
    const changed =
      action === "delete"
        ? await pool.query(
            "DELETE FROM support_inbox WHERE archived AND " + ready,
            [id, version],
          )
        : await pool.query(
            "UPDATE support_inbox SET archived=$3,version=version+1 WHERE " +
              ready,
            [id, version, action === "archive"],
          );
    return changed.rowCount ? json({ ok: true }) : conflict();
  }
  const body = typeof b.body === "string" ? b.body.trim() : "";
  if (action !== "reply" || !body || body.length > 5000)
    return fail("Введите ответ до 5000 символов.");
  if (!supportSender()) return fail("Почта площадки пока не настроена.", 503);
  // Reserve this version once, including on double-click and concurrent browser sessions.
  const reserved = await pool.query(
    `WITH claimed AS (
 UPDATE support_inbox SET version=version+1 WHERE NOT archived AND ${ready} RETURNING id,email
 ), answer AS (INSERT INTO support_answers(ticket,body) SELECT id,$3 FROM claimed RETURNING id)
 SELECT answer.id,claimed.email FROM answer,claimed`,
    [id, version, body],
  );
  const row = reserved.rows[0];
  if (!row) return conflict();
  let sent = false;
  if (valid(row.email)) {
    try {
      await sendAccountMail(
        row.email,
        "TransPort · Ответ на обращение №" + id,
        body + "\n\nСлужба поддержки TransPort\nОбращение №" + id,
      );
      sent = true;
    } catch {
      /* Do not expose SMTP diagnostics or credentials. */
    }
  }
  try {
    await pool.query("UPDATE support_answers SET state=$2 WHERE id=$1", [
      row.id,
      sent ? "sent" : "failed",
    ]);
  } catch {
    return fail(
      "Не удалось сохранить статус. Проверьте почту перед повторной отправкой.",
      503,
    );
  }
  return sent
    ? json({ ok: true })
    : fail("Отправка не подтверждена. Проверьте адрес и настройки почты.", 502);
}

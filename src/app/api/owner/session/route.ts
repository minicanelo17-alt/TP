import { ownerConfigured, ownerLoggedIn, ownerLogin, ownerLogout } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
const json = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  return json({ configured: ownerConfigured(), loggedIn: await ownerLoggedIn() });
}

export async function POST(request: Request) {
  if (!ownerConfigured()) return json({ error: "Вход владельца пока не настроен." }, 503);
  if (Number(request.headers.get("content-length") || 0) > 1000) return json({ error: "Неверные данные." }, 400);
  try {
    const raw = await request.text();
    if (raw.length > 1000) return json({ error: "Неверные данные." }, 400);
    const input = JSON.parse(raw);
    if (await ownerLogin(input.login, input.password)) return json({ ok: true });
  } catch { /* incorrect input */ }
  return json({ error: "Неверный логин или пароль владельца." }, 401);
}

export async function DELETE() {
  await ownerLogout();
  return json({ ok: true });
}

import { getShared, publicSlice } from "@/lib/platform-store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(publicSlice(await getShared()), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Не удалось загрузить данные площадки." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

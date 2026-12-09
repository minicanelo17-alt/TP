import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carrierOrders, orderAttachments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ownerLoggedIn } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const denied = (status: number, message: string) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Download a deal document. Only the two parties of the deal and the platform owner have access. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return denied(404, "Файл не найден.");
  try {
    const [file] = await db.select({ data: orderAttachments.data, fileName: orderAttachments.fileName, mimeType: orderAttachments.mimeType,
      carrierUserId: carrierOrders.carrierUserId, customerUserId: carrierOrders.customerUserId })
      .from(orderAttachments).innerJoin(carrierOrders, eq(orderAttachments.orderId, carrierOrders.id))
      .where(eq(orderAttachments.id, id)).limit(1);
    if (!file) return denied(404, "Файл не найден.");
    const me = await getCurrentUser();
    const allowed = (me && (me.id === file.carrierUserId || me.id === file.customerUserId)) || await ownerLoggedIn();
    if (!allowed) return denied(me ? 403 : 401, me ? "Нет доступа к этому файлу." : "Войдите в аккаунт, чтобы скачать файл.");
    const ascii = file.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return new Response(new Uint8Array(file.data), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.data.length),
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return denied(500, "Не удалось получить файл.");
  }
}

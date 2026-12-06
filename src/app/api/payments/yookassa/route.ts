import { reconcilePayment } from "@/lib/carrier-billing";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 20_000) return new Response(null, { status: 413 });
  let notification: { event?: string; object?: { id?: string } };
  try {
    const body = await request.text();
    if (body.length > 20_000) return new Response(null, { status: 413 });
    notification = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!notification || !["payment.succeeded", "payment.canceled"].includes(notification.event || "")) {
    return new Response(null, { status: 200 });
  }
  const paymentId = notification.object?.id;
  if (typeof paymentId !== "string" || paymentId.length > 100 || !/^[a-zA-Z0-9-]+$/.test(paymentId)) {
    return new Response(null, { status: 400 });
  }
  try {
    // The incoming body is untrusted: verify status, amount and our metadata with YooKassa API.
    await reconcilePayment(paymentId);
    return new Response(null, { status: 200 });
  } catch {
    // Non-200 prompts YooKassa to retry the notification.
    return new Response(null, { status: 503 });
  }
}

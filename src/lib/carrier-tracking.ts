"use client";

import type { CarrierEventType } from "@/lib/carrier-events-shared";

/** Batches anonymous card events from the storefront; each event is sent once per page session. */
const sent = new Set<string>();
let queue: { carrierId: number; type: CarrierEventType }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  if (!queue.length) return;
  const events = queue.splice(0, 60);
  const body = JSON.stringify({ events });
  try {
    if (navigator.sendBeacon?.(new URL("/api/carrier-events", location.href), new Blob([body], { type: "application/json" }))) {
      if (queue.length) timer = setTimeout(flush, 300);
      return;
    }
  } catch { /* fall back to fetch */ }
  fetch("/api/carrier-events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  if (queue.length) timer = setTimeout(flush, 300);
}

export function trackCarrier(type: CarrierEventType, ids: number | number[]) {
  if (typeof window === "undefined") return;
  for (const carrierId of Array.isArray(ids) ? ids : [ids]) {
    if (!Number.isSafeInteger(carrierId) || carrierId < 1) continue;
    const key = `${type}:${carrierId}`;
    if (sent.has(key)) continue;
    sent.add(key);
    queue.push({ carrierId, type });
  }
  if (queue.length && !timer) timer = setTimeout(flush, type === "impression" ? 1500 : 200);
}

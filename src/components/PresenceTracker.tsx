"use client";

import { useEffect } from "react";

function currentView() {
  const path = window.location.pathname;
  if (path === "/") {
    const view = new URLSearchParams(window.location.search).get("view") || "search";
    return ["search", "orders", "favorites", "security", "carrier"].includes(view) ? view : "search";
  }
  if (path.startsWith("/owner") || path.startsWith("/tp-owner")) return "owner";
  if (path.startsWith("/account/carrier")) return "carrier";
  if (path.startsWith("/account")) return "account";
  if (path.startsWith("/privacy")) return "privacy";
  return "other";
}

export default function PresenceTracker() {
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === "hidden") return;
      fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view: currentView() }), credentials: "same-origin", cache: "no-store", keepalive: true }).catch(() => {});
    };
    ping();
    const interval = window.setInterval(ping, 30_000);
    document.addEventListener("visibilitychange", ping);
    window.addEventListener("focus", ping);
    window.addEventListener("popstate", ping);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", ping);
      window.removeEventListener("focus", ping);
      window.removeEventListener("popstate", ping);
    };
  }, []);
  return null;
}

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.DATABASE_URL) {
    const { startFleetCleanup } = await import("@/lib/fleet-expiry");
    startFleetCleanup();
  }
}

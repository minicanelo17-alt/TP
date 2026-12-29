import { pool } from "@/db";

export const expire = `UPDATE fleet_runs SET ended=expires,stage='Срок показа истёк',lat=NULL,lon=NULL,fix=NULL WHERE ended IS NULL AND expires<=now()`;

// Read paths also check expires, independently of background cleanup.
export function startFleetCleanup() {
  const state = globalThis as typeof globalThis & { fleetCleanup?: NodeJS.Timeout };
  if (state.fleetCleanup) return;
  const sweep = async () => {
    try {
      await pool.query(expire);
      await pool.query("DELETE FROM fleet_runs WHERE ended < now()-interval '30 days'");
    } catch {
      console.error("[fleet] Не удалось очистить просроченные рейсы");
    }
  };
  void sweep();
  state.fleetCleanup = setInterval(sweep, 60000);
  state.fleetCleanup.unref();
}

import { createHash } from "node:crypto";
import { pool } from "@/db";

// Traccar JSON forwarding and a compact JSON format for other dispatch systems.
export async function POST(req: Request) {
  const token = req.headers
    .get("authorization")
    ?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!token) return new Response(null, { status: 401 });
  const hash = createHash("sha256").update(token).digest("hex");
  const source = (
    await pool.query(
      "SELECT carrier FROM fleet_sources WHERE token_hash=$1 AND NOT blocked",
      [hash],
    )
  ).rows[0];
  if (!source) return new Response(null, { status: 401 });
  if (!req.headers.get("content-type")?.includes("application/json"))
    return new Response(null, { status: 415 });
  const reader = req.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  let raw = "";
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    if (raw.length > 64000) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
  }
  const data = await Promise.resolve()
    .then(() => JSON.parse(raw + decoder.decode()))
    .catch(() => null);
  const p = data?.position ?? data;
  const ext = String(
    data?.device?.uniqueId ?? data?.uniqueId ?? p?.deviceId ?? "",
  ).trim();
  const lat = p?.latitude,
    lon = p?.longitude;
  const fix = new Date(p?.fixTime ?? "");
  if (
    !ext ||
    ext.length > 120 ||
    ext.includes("\0") ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 85.05 ||
    Math.abs(lon) > 180 ||
    !Number.isFinite(fix.getTime())
  )
    return new Response(null, { status: 422 });
  // Acknowledge stale buffered packets without displaying them or triggering retries.
  if (
    p.valid === false ||
    Date.now() - fix.getTime() > 90000 ||
    fix.getTime() > Date.now() + 5000 ||
    Number(p.accuracy) > 300
  )
    return new Response(null, { status: 204 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const auth = await client.query(
      "SELECT carrier FROM fleet_sources WHERE token_hash=$1 AND NOT blocked FOR SHARE",
      [hash],
    );
    if (auth.rowCount) {
      const d = await client.query(
        "UPDATE fleet_devices SET last_fix=$3, view_lat=CASE WHEN view_started<=$3 AND view_until>now() THEN $4::float8 END, view_lon=CASE WHEN view_started<=$3 AND view_until>now() THEN $5::float8 END WHERE carrier=$1 AND external_id=$2 AND (last_fix IS NULL OR last_fix<$3) RETURNING vehicle",
        [source.carrier, ext, fix, lat, lon],
      );
      if (d.rowCount)
        await client.query(
          `UPDATE fleet_runs SET fix=$3,lat=$4,lon=$5
 WHERE vehicle=$1 AND carrier=$2 AND ended IS NULL AND expires>now() AND started<=now() AND started<=$3 AND (fix IS NULL OR fix<$3)`,
          [d.rows[0].vehicle, source.carrier, fix, lat, lon],
        );
    }
    await client.query("COMMIT");
    return new Response(null, { status: 204 });
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

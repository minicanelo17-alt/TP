// Strict, hash-based migration runner for TransPort (run before `npm run start`).
// A migration is identified by sha256 of its SQL file — the same hash drizzle-kit stores — so
// migrations already applied by drizzle-kit are recognised regardless of their timestamps.
// Each pending migration runs in its own transaction; any error stops the start with a clear log.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL is not set.");
  process.exit(1);
}

const root = process.cwd();
const journal = JSON.parse(fs.readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8"));
const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 15000 });
const client = await pool.connect();
let failed = false;
try {
  await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
  await client.query("CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)");
  const applied = new Set((await client.query("SELECT hash FROM drizzle.__drizzle_migrations")).rows.map((r) => r.hash));
  let pending = 0;
  for (const entry of journal.entries) {
    const file = path.join(root, "drizzle", `${entry.tag}.sql`);
    if (!fs.existsSync(file)) throw new Error(`Migration file is missing: drizzle/${entry.tag}.sql`);
    const sql = fs.readFileSync(file, "utf8");
    const hash = crypto.createHash("sha256").update(sql).digest("hex");
    if (applied.has(hash)) continue;
    pending += 1;
    console.log(`[migrate] applying ${entry.tag}…`);
    const statements = sql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
    await client.query("BEGIN");
    try {
      for (const statement of statements) await client.query(statement);
      await client.query("INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)", [hash, entry.when]);
      await client.query("COMMIT");
      console.log(`[migrate] ✓ ${entry.tag}`);
    } catch (error) {
      await client.query("ROLLBACK");
      console.error(`[migrate] ✕ ${entry.tag} failed and was rolled back: ${error.message}`);
      failed = true;
      break;
    }
  }
  if (!failed) console.log(pending ? `[migrate] done, applied ${pending}` : "[migrate] database is up to date");
} catch (error) {
  console.error(`[migrate] ✕ ${error.message}`);
  failed = true;
} finally {
  client.release();
  await pool.end();
}
process.exit(failed ? 1 : 0);

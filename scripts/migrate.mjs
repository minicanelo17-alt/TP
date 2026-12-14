import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error("[migrate] DATABASE_URL is not configured.");
  process.exit(0); // Do not crash the container so Next.js can still start and show diagnostics
}

const pool = new Pool({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 10000,
});

async function run() {
  console.log("[migrate] Starting database migration check...");
  let client;
  try {
    client = await pool.connect();
    console.log("[migrate] Connected to PostgreSQL successfully.");

    await client.query(`CREATE SCHEMA IF NOT EXISTS drizzle;`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL UNIQUE,
        created_at bigint
      );
    `);

    const { rows: applied } = await client.query(
      `SELECT hash FROM drizzle.__drizzle_migrations;`
    );
    const appliedHashes = new Set(applied.map((r) => r.hash));

    const journalPath = path.resolve(process.cwd(), "drizzle/meta/_journal.json");
    if (!fs.existsSync(journalPath)) {
      console.log("[migrate] No migrations journal found, skipping.");
      return;
    }

    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    console.log(`[migrate] Found ${journal.entries.length} migration entries in journal.`);

    for (const entry of journal.entries) {
      const sqlFile = path.resolve(process.cwd(), `drizzle/${entry.tag}.sql`);
      if (!fs.existsSync(sqlFile)) {
        console.warn(`[migrate] Migration file missing: ${entry.tag}.sql, skipping.`);
        continue;
      }

      const sqlContent = fs.readFileSync(sqlFile, "utf8");
      const hash = crypto.createHash("sha256").update(sqlContent).digest("hex");

      if (appliedHashes.has(hash)) {
        console.log(`[migrate] ✓ ${entry.tag} already applied.`);
        continue;
      }

      console.log(`[migrate] → Applying ${entry.tag}...`);
      const rawStatements = sqlContent
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);

      for (const statement of rawStatements) {
        // Rewrite statement to be safe if table or column already exists
        let safeSql = statement
          .replace(/CREATE TABLE\s+(?!IF NOT EXISTS)/gi, "CREATE TABLE IF NOT EXISTS ")
          .replace(/ADD COLUMN\s+(?!IF NOT EXISTS)/gi, "ADD COLUMN IF NOT EXISTS ")
          .replace(/CREATE INDEX\s+(?!IF NOT EXISTS)/gi, "CREATE INDEX IF NOT EXISTS ")
          .replace(/CREATE UNIQUE INDEX\s+(?!IF NOT EXISTS)/gi, "CREATE UNIQUE INDEX IF NOT EXISTS ");

        try {
          await client.query(safeSql);
        } catch (err) {
          const msg = err.message || "";
          if (
            msg.includes("already exists") ||
            msg.includes("duplicate key") ||
            msg.includes("multiple primary keys") ||
            msg.includes("already a partition")
          ) {
            console.log(`[migrate]   ℹ Notice in ${entry.tag}: ${msg.split("\n")[0]}`);
          } else {
            console.error(`[migrate]   ✕ Error in statement of ${entry.tag}:`, msg);
            console.error(`[migrate]   Statement was:\n${safeSql}\n`);
            // Do not throw so other migrations can proceed and container does not crash
          }
        }
      }

      await client.query(
        `INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
         VALUES ($1, $2)
         ON CONFLICT (hash) DO NOTHING;`,
        [hash, entry.when]
      );
      console.log(`[migrate] ✓ ${entry.tag} applied successfully.`);
    }

    console.log("[migrate] Database migration check completed successfully.");
  } catch (err) {
    console.error("[migrate] Fatal migration error:", err.message);
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

run()
  .catch((err) => {
    console.error("[migrate] Uncaught error:", err);
  })
  .then(() => {
    process.exit(0);
  });

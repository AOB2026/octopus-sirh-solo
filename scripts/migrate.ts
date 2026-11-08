import { mkdirSync } from "node:fs";
// Applique les migrations du dossier ./drizzle sur la base configurée.
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";

async function main() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false } });
    await migratePg(drizzlePg(pool), { migrationsFolder: "./drizzle" });
    await pool.end();
    console.log("Migrations appliquées sur PostgreSQL.");
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    mkdirSync("./.data", { recursive: true });
    const client = new PGlite("./.data/pglite");
    await migratePglite(drizzlePglite(client), { migrationsFolder: "./drizzle" });
    await client.close();
    console.log("Migrations appliquées sur la base locale (.data/pglite).");
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

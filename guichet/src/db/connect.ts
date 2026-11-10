import { mkdirSync } from "node:fs";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;
/** Journal des migrations rangé dans le schéma « guichet » : il ne se mélange jamais avec celui du SIRH, même sur un serveur PostgreSQL partagé. */
export const MIGRATIONS = { migrationsFolder: "./drizzle", migrationsSchema: "guichet", migrationsTable: "__migrations" };

/** Production : GUICHET_DATABASE_URL (ou DATABASE_URL). En local : base embarquée dans .data/. */
export async function creerConnexion(): Promise<{ db: Db; migrer: () => Promise<void>; fermer: () => Promise<void> }> {
  const url = process.env.GUICHET_DATABASE_URL ?? process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 4, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false } });
    const d = drizzlePg(pool, { schema });
    return { db: d as unknown as Db, migrer: async () => { await pool.query('CREATE SCHEMA IF NOT EXISTS "guichet"'); const { migrate } = await import("drizzle-orm/node-postgres/migrator"); await migrate(d, MIGRATIONS); }, fermer: () => pool.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  mkdirSync("./.data", { recursive: true });
  const pg = new PGlite("./.data/pglite");
  const d = drizzlePglite(pg, { schema });
  return { db: d as unknown as Db, migrer: async () => { await pg.exec('CREATE SCHEMA IF NOT EXISTS "guichet"'); const { migrate } = await import("drizzle-orm/pglite/migrator"); await migrate(d, MIGRATIONS); }, fermer: () => pg.close() };
}

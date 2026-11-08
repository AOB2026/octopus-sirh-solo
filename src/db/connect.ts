import { mkdirSync } from "node:fs";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<any, typeof schema>;

/**
 * En production : DATABASE_URL pointe vers PostgreSQL.
 * En local sans DATABASE_URL : base PostgreSQL embarquée (PGlite) dans .data/.
 */
export async function creerConnexion(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({
      connectionString: url,
      max: 5,
      ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false },
    });
    return drizzlePg(pool, { schema }) as unknown as Db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  mkdirSync("./.data", { recursive: true });
  return drizzlePglite(new PGlite("./.data/pglite"), { schema }) as unknown as Db;
}

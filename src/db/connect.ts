import { mkdirSync } from "node:fs";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { dossierPglite, urlBase } from "../lib/environnement";

export type Db = PgDatabase<any, typeof schema>;
export const PGLITE_CONF = ["shared_buffers=32MB", "work_mem=4MB", "maintenance_work_mem=16MB", "wal_buffers=1MB", "temp_buffers=4MB"];

/**
 * En production : DATABASE_URL pointe vers PostgreSQL.
 * En local sans DATABASE_URL : base PostgreSQL embarquée (PGlite) dans .data/.
 */
export async function creerConnexion(): Promise<Db> {
  const url = urlBase();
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
  mkdirSync(dossierPglite(), { recursive: true });
  // Lot 80 : réglages mémoire réduits (l'offre gratuite de Render limite le service de recette à 512 Mo ; défaut PostgreSQL ≈ 700 Mo ici)
  return drizzlePglite(new PGlite(`${dossierPglite()}/pglite`, { postgresqlconf: PGLITE_CONF }), { schema }) as unknown as Db;
}

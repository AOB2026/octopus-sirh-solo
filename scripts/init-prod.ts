// Démarrage en production : applique les migrations, puis charge le CSV UNIQUEMENT si la base est vide.
// Idempotent : peut être relancé à chaque déploiement sans écraser de données.
import { readFileSync } from "node:fs";
import { count } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { collaborateurs } from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL est obligatoire en production.");
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new Error("SESSION_SECRET (32 caractères minimum) est obligatoire en production.");
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 2, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false } });
  const db = drizzle(pool, { schema: await import("../src/db/schema") });
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations appliquées.");
  const [{ n }] = await db.select({ n: count() }).from(collaborateurs);
  if (Number(n) === 0) {
    const mdp = process.env.DEMO_PASSWORD;
    if (!mdp || mdp.length < 10) throw new Error("DEMO_PASSWORD (10 caractères minimum) est obligatoire pour le premier chargement.");
    const fichier = process.env.SEED_CSV ?? "data/collaborateurs.csv";
    const r = await importerCollaborateurs(db as never, new Uint8Array(readFileSync(fichier)), fichier, { motDePasseInitial: mdp });
    console.log(`Premier chargement : ${r.lignesImportees} collaborateurs, ${r.comptesCrees} comptes.`);
  } else {
    console.log(`Base déjà alimentée (${n} collaborateurs) : aucun chargement.`);
  }
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });

import { assurerBadgeusesDemo } from "../src/lib/badgeuses-db";
import { appliquerDonneesLot77 } from "../src/lib/donnees-lot77-db";
import { preparerCoffresDemo } from "../src/lib/coffre-db";
import { deposerBulletinsDemo } from "../src/lib/bulletins-demo-db";
import { mettreAJourDocumentsNereis } from "../src/lib/documents-nereis-db";
// Démarrage de l'environnement de RECETTE (lot 54) : base séparée de la production, jamais DATABASE_URL.
// Base = DATABASE_URL_RECETTE si fournie, sinon PGlite locale au service (réinitialisée à chaque déploiement sur l'offre gratuite).
import { readFileSync } from "node:fs";
import { count } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { creerConnexion } from "../src/db/connect";
import { collaborateurs, demandesAbsence } from "../src/db/schema";
import { urlBase } from "../src/lib/environnement";
import { getDateReference, renommerEntrepriseNereis } from "../src/lib/parametres";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerModelesDefaut } from "../src/lib/courriers-db";
import { assurerAffectationsInitiales, assurerCyclesDefaut } from "../src/lib/cycles-db";
import { assurerReglesDefaut, assurerReglesGta } from "../src/lib/regles-paie-db";
import { genererBadgeagesAnnee, genererBadgeagesDemo } from "../src/lib/gta-demo";
import { assurerActualitesDemo, assurerEcheancesDemo } from "../src/lib/volet-db";
import { assurerPostesDepuisCollaborateurs } from "../src/lib/entree-db";
import { chargerDemoAbsences } from "../src/lib/demo/absences";
import { chargerDemoFormation } from "../src/lib/demo/formation";
import { chargerDemoRecrutement } from "../src/lib/demo/recrutement";
import { chargerDemoPerformance } from "../src/lib/demo/performance";
import { appliquerMotsDePasseDemo } from "./mdp-demo";

async function main() {
  if (process.env.ENVIRONNEMENT !== "recette") throw new Error("init-recette : ENVIRONNEMENT=recette est obligatoire.");
  if (urlBase() && urlBase() === process.env.DATABASE_URL) throw new Error("La base de recette ne peut pas être la base de production.");
  const db = await creerConnexion();
  if (urlBase()) { const { migrate } = await import("drizzle-orm/node-postgres/migrator"); await migrate(db as never, { migrationsFolder: "./drizzle" }); }
  else { const { migrate } = await import("drizzle-orm/pglite/migrator"); await migrate(db as never, { migrationsFolder: "./drizzle" }); }
  console.log(`Recette : migrations appliquées (${urlBase() ? "PostgreSQL de recette" : "PGlite locale"}).`);
  const [{ n }] = await db.select({ n: count() }).from(collaborateurs);
  if (Number(n) === 0) {
    const r = await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "collaborateurs.csv", { motDePasseInitial: randomBytes(18).toString("base64url") });
    console.log(`Recette : ${r.lignesImportees} collaborateurs chargés.`);
  }
  const ref = (await getDateReference(db)).date;
  const [{ nAbs }] = await db.select({ nAbs: count() }).from(demandesAbsence);
  if (Number(nAbs) === 0) await chargerDemoAbsences(db, ref);
  await chargerDemoFormation(db, ref); await chargerDemoRecrutement(db, ref); await chargerDemoPerformance(db, ref);
  await assurerModelesDefaut(db); await assurerCyclesDefaut(db); await assurerAffectationsInitiales(db);
  await assurerReglesDefaut(db); await assurerReglesGta(db); await genererBadgeagesDemo(db, ref); await genererBadgeagesAnnee(db, ref);
  await assurerActualitesDemo(db, ref); await assurerEcheancesDemo(db, ref, true); await assurerPostesDepuisCollaborateurs(db); await renommerEntrepriseNereis(db); await mettreAJourDocumentsNereis(db); await appliquerDonneesLot77(db, ref); await preparerCoffresDemo(db); await deposerBulletinsDemo(db, ref); await assurerBadgeusesDemo(db, ref);
  await appliquerMotsDePasseDemo(db); // mêmes mots de passe de démonstration qu'en production (empreintes uniquement)
  console.log("Recette prête.");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });

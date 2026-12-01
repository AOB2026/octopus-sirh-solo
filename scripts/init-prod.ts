import { assurerBadgeusesDemo } from "../src/lib/badgeuses-db";
import { appliquerDonneesLot77 } from "../src/lib/donnees-lot77-db";
import { preparerCoffresDemo } from "../src/lib/coffre-db";
import { deposerBulletinsDemo } from "../src/lib/bulletins-demo-db";
import { regenererReglementsSignes } from "../src/lib/reglement-interieur-db";
import { mettreAJourDocumentsNereis } from "../src/lib/documents-nereis-db";
// Démarrage en production : applique les migrations, puis charge le CSV UNIQUEMENT si la base est vide.
// Idempotent : peut être relancé à chaque déploiement sans écraser de données.
import { readFileSync } from "node:fs";
import { count } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { collaborateurs, demandesAbsence } from "../src/db/schema";
import { getDateReference, renommerEntrepriseNereis } from "../src/lib/parametres";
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
import { importerCollaborateurs } from "../src/lib/import-db";
import { appliquerMotsDePasseDemo } from "./mdp-demo";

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
  // Données de démonstration (fictives) : chargées une seule fois par module, jamais écrasées ensuite.
  const [{ nAbs }] = await db.select({ nAbs: count() }).from(demandesAbsence);
  const ref = (await getDateReference(db as never)).date;
  if (Number(n) > 0 && Number(nAbs) === 0 && process.env.DEMO_DATA !== "false") { await chargerDemoAbsences(db as never, ref); console.log("Absences de démonstration chargées."); }
  if (process.env.DEMO_DATA !== "false") { const f = await chargerDemoFormation(db as never, ref); if (f.charge) console.log("Formation de démonstration chargée."); }
  if (process.env.DEMO_DATA !== "false") { const r = await chargerDemoRecrutement(db as never, ref); if (r.charge) console.log("Recrutement de démonstration chargé."); }
  if (process.env.DEMO_DATA !== "false") { const r = await chargerDemoPerformance(db as never, ref); if (r.charge) console.log("Performance de démonstration chargée."); }
  { const n = await assurerModelesDefaut(db as never); if (n) console.log(`Modèles de courriers créés : ${n}.`); }
  { const n = await assurerCyclesDefaut(db as never), m = await assurerAffectationsInitiales(db as never); if (n || m) console.log(`Cycles horaires : ${n} cycles créés, ${m} affectations initiales.`); }
  { const r = await assurerReglesDefaut(db as never); if (r) console.log(`Référentiel de paie : ${r} règles de démonstration (valeurs fictives).`); }
  { const r = await assurerReglesGta(db as never); if (r) console.log(`Règles GTA : ${r} règles de démonstration (valeurs à valider).`); }
  { const b = await genererBadgeagesDemo(db as never, (await getDateReference(db as never)).date); if (b) console.log(`GTA : ${b} badgeages fictifs de démonstration.`); }
  if (process.env.DEMO_DATA !== "false") { const b = await genererBadgeagesAnnee(db as never, (await getDateReference(db as never)).date); if (b) console.log(`GTA : ${b} badgeages fictifs sur l'année (profils variés).`); }
  { const n = await assurerBadgeusesDemo(db as never, (await getDateReference(db as never)).date); if (n) console.log(`Badgeuses : ${n} badgeuse(s) de démonstration (lot 83).`); }
  { const n = await assurerActualitesDemo(db as never, (await getDateReference(db as never)).date); if (n) console.log(`Actualités : ${n} actualités fictives de démonstration.`); }
  { const e = await assurerEcheancesDemo(db as never, (await getDateReference(db as never)).date, true); if (e.actualites + e.sessions) console.log(`Échéances de démonstration : ${e.actualites} événement(s) et ${e.sessions} session(s) ajoutés.`); }
  { const n = await assurerPostesDepuisCollaborateurs(db as never); if (n) console.log(`Postes : ${n} postes créés à partir des collaborateurs (dont 3 ouverts, fictifs).`); }
  if (await renommerEntrepriseNereis(db as never)) console.log("Entreprise renommée en Nereis.");
  { const r = await mettreAJourDocumentsNereis(db as never); if (r) console.log(`Documents mis à jour (Nereis) : ${r.documents} + ${r.coffre} dans le coffre.`); }
  if (process.env.DEMO_DATA !== "false") { const n = await preparerCoffresDemo(db as never); if (n) console.log(`Coffres-forts des profils de démonstration ouverts : ${n}.`); }
  if (process.env.DEMO_DATA !== "false") { const n = await deposerBulletinsDemo(db as never, (await getDateReference(db as never)).date); if (n) console.log(`Coffres-forts de démonstration : ${n} bulletin(s) de paie déposé(s).`); }
  { const r = await appliquerDonneesLot77(db as never, (await getDateReference(db as never)).date); if (r.cdd || r.visites || r.offres.liees) console.log(`Données : ${r.cdd} CDD prolongés au 31/12/2028, ${r.visites} visites médicales, ${r.offres.liees} offres reliées à une position (${r.offres.creees} créées).`); }
  { const n = await regenererReglementsSignes(db as never); if (n) console.log(`Règlement intérieur : ${n} exemplaire(s) signé(s) régénéré(s) (encarts de signature).`); }
  if (process.env.DEMO_DATA !== "false" && (await appliquerMotsDePasseDemo(db))) console.log("Mots de passe de démonstration réinitialisés par profil.");
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });

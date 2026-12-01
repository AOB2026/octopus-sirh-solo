import { assurerBadgeusesDemo } from "../src/lib/badgeuses-db";
import { appliquerDonneesLot77 } from "../src/lib/donnees-lot77-db";
import { preparerCoffresDemo } from "../src/lib/coffre-db";
import { deposerBulletinsDemo } from "../src/lib/bulletins-demo-db";
// Charge des données fictives pour que les tableaux de bord soient parlants en démonstration :
// absences, puis formation (catalogue, sessions, inscriptions, habilitations). Relatif à la date de référence (ou à aujourd'hui).
import { creerConnexion } from "../src/db/connect";
import { getDateReference } from "../src/lib/parametres";
import { assurerModelesDefaut } from "../src/lib/courriers-db";
import { assurerAffectationsInitiales, assurerCyclesDefaut } from "../src/lib/cycles-db";
import { assurerReglesDefaut, assurerReglesGta } from "../src/lib/regles-paie-db";
import { genererBadgeagesDemo } from "../src/lib/gta-demo";
import { assurerActualitesDemo, assurerEcheancesDemo } from "../src/lib/volet-db";
import { assurerPostesDepuisCollaborateurs } from "../src/lib/entree-db";
import { chargerDemoAbsences } from "../src/lib/demo/absences";
import { chargerDemoFormation } from "../src/lib/demo/formation";
import { chargerDemoRecrutement } from "../src/lib/demo/recrutement";
import { chargerDemoPerformance } from "../src/lib/demo/performance";

async function main() {
  const db = await creerConnexion();
  const ref = (await getDateReference(db)).date;
  const a = await chargerDemoAbsences(db, ref);
  console.log(`Date de référence : ${ref}`);
  console.log(`Absences fictives créées : ${a.creees} (dont ${a.enAttente} en attente, ${a.cetteSemaine} cette semaine)`);
  const f = await chargerDemoFormation(db, ref);
  console.log(f.charge ? "Formation : catalogue, sessions, inscriptions et habilitations de démonstration créés." : "Formation : données déjà présentes, rien à faire.");
  const r = await chargerDemoRecrutement(db, ref);
  console.log(r.charge ? "Recrutement : offres, candidats, entretiens et checklists de démonstration créés." : "Recrutement : données déjà présentes, rien à faire.");
  const p = await chargerDemoPerformance(db, ref);
  console.log(p.charge ? "Performance : campagnes, entretiens, objectifs et potentiels de démonstration créés." : "Performance : données déjà présentes, rien à faire.");
  console.log(`Modèles de courriers créés : ${await assurerModelesDefaut(db)}.`);
  console.log(`Cycles horaires : ${await assurerCyclesDefaut(db)} cycles, ${await assurerAffectationsInitiales(db)} affectations initiales.`);
  console.log(`Référentiel de paie : ${await assurerReglesDefaut(db)} règles de démonstration (valeurs fictives).`);
  console.log(`Règles GTA : ${await assurerReglesGta(db)} règles de démonstration (valeurs à valider).`);
  console.log(`Badgeuses : ${await assurerBadgeusesDemo(db, ref)} badgeuse(s) de démonstration.`);
  console.log(`GTA : ${await genererBadgeagesDemo(db, ref)} badgeages fictifs de démonstration.`);
  console.log(`Actualités : ${await assurerActualitesDemo(db, ref)} actualités fictives.`);
  await assurerEcheancesDemo(db, ref, true);
  console.log(`Postes : ${await assurerPostesDepuisCollaborateurs(db)} postes.`);
  { const r = await appliquerDonneesLot77(db, ref); console.log(`Données lot 77 : ${r.cdd} CDD, ${r.visites} visites, ${r.offres.liees} offres reliées.`); }
  console.log(`Coffres-forts des profils de démonstration : ${await preparerCoffresDemo(db)}.`);
  console.log(`Bulletins de démonstration dans les coffres : ${await deposerBulletinsDemo(db, ref)}.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });

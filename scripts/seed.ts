// Charge data/collaborateurs.csv dans la base (crée aussi les comptes de démonstration).
import { readFileSync } from "node:fs";
import { creerConnexion } from "../src/db/connect";
import { importerCollaborateurs } from "../src/lib/import-db";

async function main() {
  const db = await creerConnexion();
  const fichier = process.argv[2] ?? "data/collaborateurs.csv";
  const mdp = process.env.DEMO_PASSWORD ?? "Octopus!2026";
  const r = await importerCollaborateurs(db, new Uint8Array(readFileSync(fichier)), fichier, { motDePasseInitial: mdp });
  console.log(`Lignes lues : ${r.lignesLues} · importées : ${r.lignesImportees} · rejetées : ${r.lignesRejetees}`);
  console.log(`Créés : ${r.crees} · modifiés : ${r.modifies} · inchangés : ${r.inchanges} · comptes créés : ${r.comptesCrees}`);
  console.log(`Anomalies : ${r.anomalies.length} (${r.anomalies.filter((a) => a.severite === "erreur").length} erreurs)`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });

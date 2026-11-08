// Génère des absences fictives pour que les tableaux de bord soient parlants en démonstration.
// Relatif à la date de référence (ou à aujourd'hui). Idempotent : les anciennes données de démo sont remplacées.
import { and, eq, like, ne, inArray } from "drizzle-orm";
import { creerConnexion } from "../src/db/connect";
import { collaborateurs, demandesAbsence } from "../src/db/schema";
import { getDateReference } from "../src/lib/parametres";
import { ajouterJours, compterJoursOuvres, estJourOuvre, semaineDe } from "../src/lib/gta";

const MARQUE = "[démo]";
function prng(graine: number) { // petit générateur reproductible
  return () => { graine |= 0; graine = (graine + 0x6d2b79f5) | 0; let t = Math.imul(graine ^ (graine >>> 15), 1 | graine); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function main() {
  const db = await creerConnexion();
  const ref = (await getDateReference(db)).date;
  const alea = prng(2026);
  await db.delete(demandesAbsence).where(like(demandesAbsence.commentaire, `${MARQUE}%`));

  const personnes = await db.select().from(collaborateurs).where(and(ne(collaborateurs.typeContrat, "Freelance"), eq(collaborateurs.statut, "en_poste")));
  const dejaPris = new Map<number, Array<[string, string]>>();
  const libre = (id: number, d: string, f: string) => !(dejaPris.get(id) ?? []).some(([a, b]) => d <= b && f >= a);
  const premierOuvre = (d: string) => { while (!estJourOuvre(d)) d = ajouterJours(d, 1); return d; };
  const lignes: (typeof demandesAbsence.$inferInsert)[] = [];
  const ajouter = (id: number, type: string, debut: string, duree: number, statut: string) => {
    debut = premierOuvre(debut);
    let fin = debut, n = 1;
    while (n < duree) { fin = ajouterJours(fin, 1); if (estJourOuvre(fin)) n++; }
    if (!libre(id, debut, fin)) return;
    dejaPris.set(id, [...(dejaPris.get(id) ?? []), [debut, fin]]);
    lignes.push({ idCollaborateur: id, type, dateDebut: debut, dateFin: fin, jours: String(compterJoursOuvres(debut, fin)), statut, commentaire: `${MARQUE} données fictives` });
  };
  const choisir = <T,>(a: T[]) => a[Math.floor(alea() * a.length)];
  const semaine = semaineDe(ref);

  personnes.forEach((p, i) => {
    // Historique des 12 derniers mois : 0 à 3 absences validées par personne
    const n = Math.floor(alea() * 4);
    for (let k = 0; k < n; k++) {
      const type = choisir(["CP", "CP", "RTT", "Maladie", "Autre"]);
      const debut = ajouterJours(ref, -Math.floor(20 + alea() * 330));
      ajouter(p.idCollaborateur, type, debut, 1 + Math.floor(alea() * (type === "CP" ? 8 : 3)), "validee");
    }
    // Absents cette semaine : une personne sur 12
    if (i % 12 === 0) ajouter(p.idCollaborateur, choisir(["CP", "RTT", "Maladie"]), semaine.debut, 2 + Math.floor(alea() * 3), "validee");
    // Demandes en attente : une personne sur 9, dans les prochaines semaines
    if (i % 9 === 4) ajouter(p.idCollaborateur, choisir(["CP", "RTT"]), ajouterJours(ref, 14 + Math.floor(alea() * 40)), 1 + Math.floor(alea() * 4), "soumise");
  });

  // Ne jamais dépasser le solde des demandes en attente (sinon la démo montrerait une demande impossible).
  const soldes = new Map(personnes.map((p) => [p.idCollaborateur, { CP: Number(p.soldeCp), RTT: Number(p.soldeRtt) }]));
  const retenues = lignes.filter((l) => l.statut !== "soumise" || (l.type !== "CP" && l.type !== "RTT") || Number(l.jours) <= soldes.get(l.idCollaborateur)![l.type as "CP" | "RTT"]);
  if (retenues.length) await db.insert(demandesAbsence).values(retenues);
  console.log(`Date de référence : ${ref}`);
  console.log(`Absences fictives créées : ${retenues.length} (dont ${retenues.filter((l) => l.statut === "soumise").length} en attente, ${retenues.filter((l) => l.statut === "validee" && l.dateDebut >= semaine.debut && l.dateDebut <= semaine.fin).length} cette semaine)`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });

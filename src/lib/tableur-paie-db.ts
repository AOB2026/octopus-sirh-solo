import { eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, paieBulletins, paiePeriodes } from "@/db/schema";
import type { Acteur } from "./gta-db";
import type { ResultatReg } from "./paie-reglementaire";
import { calculerPeriode } from "./paie-reg-db";

/**
 * Tableur de paie (lot 75) : vue « type Excel » du DataLab. Une ligne par salarié, une colonne par rubrique, filtrable par famille
 * de rubriques, par rubrique, par service et par nom, triable, avec ligne de total. Lecture seule ; aucune donnée bancaire.
 */
export const FAMILLES = ["Totaux", "Rémunération", "Cotisations salariales", "Cotisations patronales", "Net"] as const;
export type Famille = (typeof FAMILLES)[number];
export type Rubrique = { cle: string; libelle: string; famille: Famille };
export type LigneTableur = { id: number; nom: string; service: string; v: Record<string, number> };
export type Tableur = { rubriques: Rubrique[]; lignes: LigneTableur[]; provisoire: boolean };

const TOTAUX: [string, string][] = [["T:brut", "Brut"], ["T:cotisSal", "Cotisations salariales"], ["T:cotisPat", "Cotisations patronales"], ["T:netImposable", "Net imposable"], ["T:pas", "Prélèvement à la source"], ["T:net", "Net à payer"], ["T:cout", "Coût employeur"], ["T:heures", "Heures rémunérées"]];
const r2 = (x: number) => Math.round(x * 100) / 100;

function versLigne(id: number, nom: string, service: string, r: ResultatReg, rub: Map<string, Rubrique>): LigneTableur {
  const t = r.totaux, v: Record<string, number> = {
    "T:brut": t.brut, "T:cotisSal": t.cotisationsSalariales, "T:cotisPat": t.cotisationsPatronales, "T:netImposable": t.netImposable, "T:pas": t.pas, "T:net": t.netAPayer, "T:cout": t.coutEmployeur, "T:heures": t.heures,
  };
  const add = (cle: string, libelle: string, famille: Famille, montant: number) => {
    if (!montant) return;
    if (!rub.has(cle)) rub.set(cle, { cle, libelle, famille });
    v[cle] = r2((v[cle] ?? 0) + montant);
  };
  for (const l of r.remuneration) add(`R:${l.libelle}`, l.libelle, "Rémunération", l.montant);
  for (const c of r.cotisations) { add(`S:${c.libelle}`, c.libelle, "Cotisations salariales", c.montantSal); add(`P:${c.libelle}`, c.libelle, "Cotisations patronales", c.montantPat); }
  for (const l of r.netLignes) add(`N:${l.libelle}`, l.libelle, "Net", l.montant);
  return { id, nom, service, v };
}

export async function tableurPaie(db: Db, a: Acteur, idPeriode: number): Promise<Tableur | null> {
  if (a.role !== "RH_ADMIN") return null;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p || p.moteur !== "complet") return null;
  const rub = new Map<string, Rubrique>(TOTAUX.map(([cle, libelle]) => [cle, { cle, libelle, famille: "Totaux" as Famille }]));
  let lignes: LigneTableur[];
  if (p.statut === "validee") {
    const l = await db.select({ b: paieBulletins, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(paieBulletins)
      .innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieBulletins.idCollaborateur)).where(eq(paieBulletins.idPeriode, idPeriode));
    lignes = l.filter((x) => x.b.detail).map(({ b, prenom, nom }) => versLigne(b.idCollaborateur, `${nom.toUpperCase()} ${prenom}`, b.codeService ?? "", b.detail as ResultatReg, rub));
  } else {
    // Lot 81 : résultats du calcul lancé (source unique du cycle) ; à défaut, calcul provisoire
    const { resultatsPeriode } = await import("./paie-cycle-db");
    const res = await resultatsPeriode(db, idPeriode);
    if (res && res.source === "calcul") lignes = res.bulletins.map((b) => versLigne(b.idCollaborateur, `${b.nom.toUpperCase()} ${b.prenom}`, b.service, b.resultat, rub));
    else {
    const calc = await calculerPeriode(db, idPeriode);
    lignes = (calc?.lignes ?? []).map((l) => versLigne(l.c.idCollaborateur, `${l.c.nom.toUpperCase()} ${l.c.prenom}`, l.c.codeService, l.resultat, rub));
    }
  }
  const ordre = (f: Famille) => FAMILLES.indexOf(f);
  const rubriques = [...rub.values()].sort((x, y) => ordre(x.famille) - ordre(y.famille) || (x.famille === "Totaux" ? 0 : x.libelle.localeCompare(y.libelle)));
  return { rubriques, lignes: lignes.sort((x, y) => x.nom.localeCompare(y.nom)), provisoire: p.statut !== "validee" };
}

export type FiltreTableur = { familles: string[]; rubriques: string[]; q: string; service: string; tri: string; sens: "asc" | "desc" };

/** Filtrage et tri (fonction pure) : familles cochées (par défaut les totaux), rubriques choisies, recherche, service, tri par colonne. */
export function filtrerTableur(t: Tableur, f: FiltreTableur) {
  const fams = f.familles.length ? f.familles : f.rubriques.length ? [] : ["Totaux"];
  const colonnes = t.rubriques.filter((r) => fams.includes(r.famille) || f.rubriques.includes(r.cle));
  const q = f.q.trim().toLowerCase();
  let lignes = t.lignes.filter((l) => (!q || l.nom.toLowerCase().includes(q) || String(l.id) === q) && (!f.service || l.service === f.service));
  if (f.tri) {
    const s = f.sens === "desc" ? -1 : 1;
    lignes = [...lignes].sort((x, y) => f.tri === "nom" ? s * x.nom.localeCompare(y.nom) : f.tri === "service" ? s * x.service.localeCompare(y.service) : s * ((x.v[f.tri] ?? 0) - (y.v[f.tri] ?? 0)));
  }
  const totaux = Object.fromEntries(colonnes.map((c) => [c.cle, r2(lignes.reduce((s, l) => s + (l.v[c.cle] ?? 0), 0))]));
  return { colonnes, lignes, totaux, services: [...new Set(t.lignes.map((l) => l.service))].sort() };
}

export async function journaliserExportTableur(db: Db, a: Acteur, idPeriode: number, n: number) {
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_tableur_export", objet: String(idPeriode), detail: { lignes: n } });
}

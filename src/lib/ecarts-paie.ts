import type { ResultatReg } from "./paie-reglementaire";

/**
 * Écarts de paie M / M-1 (lot 75) : fonctions pures. Pour chaque salarié, compare le bulletin du mois à celui du mois précédent,
 * classe l'écart (normal, à vérifier, fort, entrée, sortie) et l'explique par les rubriques qui ont le plus bougé.
 */
export type RubriqueMontant = { libelle: string; montant: number };
export type BulletinComparable = {
  id: number; nom: string; service: string;
  brut: number; net: number; cotisSal: number; cout: number; pas: number; tauxPas: number | null;
  rubriques: RubriqueMontant[];
};
export type NiveauEcart = "stable" | "a_verifier" | "fort" | "entree" | "sortie";
export type LigneEcart = {
  id: number; nom: string; service: string; m: BulletinComparable | null; m1: BulletinComparable | null;
  ecartBrut: number; ecartNet: number; ecartCout: number; pctNet: number | null; niveau: NiveauEcart; causes: string[];
};
export type Seuils = { pct: number; montant: number; fort: number };
export const SEUILS_DEFAUT: Seuils = { pct: 5, montant: 100, fort: 20 };
export const LIBELLE_NIVEAU: Record<NiveauEcart, string> = { stable: "Stable", a_verifier: "À vérifier", fort: "Écart fort", entree: "Entrée", sortie: "Sortie" };

const r2 = (x: number) => Math.round(x * 100) / 100;
const eur = (n: number) => `${n < 0 ? "-" : "+"}${Math.abs(n).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;

/** Rubriques comparables d'un bulletin complet : rémunération et éléments du net (les libellés servent de clé). */
export function rubriquesDe(r: ResultatReg): RubriqueMontant[] {
  const m = new Map<string, number>();
  for (const l of [...r.remuneration, ...r.netLignes]) m.set(l.libelle, r2((m.get(l.libelle) ?? 0) + l.montant));
  return [...m.entries()].map(([libelle, montant]) => ({ libelle, montant }));
}

export function depuisResultat(id: number, nom: string, service: string, r: ResultatReg): BulletinComparable {
  const t = r.totaux;
  return { id, nom, service, brut: t.brut, net: t.netAPayer, cotisSal: t.cotisationsSalariales, cout: t.coutEmployeur, pas: t.pas, tauxPas: t.modePas === "aucun" ? null : t.tauxPas, rubriques: rubriquesDe(r) };
}

/** Explication automatique : rubriques apparues, disparues ou dont le montant a changé, triées par impact. */
export function expliquerEcart(m: BulletinComparable, m1: BulletinComparable, max = 3): string[] {
  const a = new Map(m1.rubriques.map((x) => [x.libelle, x.montant])), b = new Map(m.rubriques.map((x) => [x.libelle, x.montant]));
  const diffs: { texte: string; poids: number }[] = [];
  for (const [lib, v] of b) {
    const avant = a.get(lib);
    if (avant === undefined) diffs.push({ texte: `Nouvelle rubrique : ${lib} (${eur(v)})`, poids: Math.abs(v) });
    else if (Math.abs(v - avant) >= 1) diffs.push({ texte: `${lib} : ${eur(r2(v - avant))}`, poids: Math.abs(v - avant) });
  }
  for (const [lib, v] of a) if (!b.has(lib) && Math.abs(v) >= 1) diffs.push({ texte: `Rubrique absente ce mois : ${lib} (${eur(-v)})`, poids: Math.abs(v) });
  if (m.tauxPas !== null && m1.tauxPas !== null && m.tauxPas !== m1.tauxPas) diffs.push({ texte: `Taux de prélèvement à la source : ${String(m1.tauxPas).replace(".", ",")} % → ${String(m.tauxPas).replace(".", ",")} %`, poids: Math.abs(m.pas - m1.pas) });
  return diffs.sort((x, y) => y.poids - x.poids).slice(0, max).map((d) => d.texte);
}

export function comparer(mois: BulletinComparable[], precedent: BulletinComparable[], s: Seuils = SEUILS_DEFAUT): LigneEcart[] {
  const prec = new Map(precedent.map((b) => [b.id, b])), cour = new Map(mois.map((b) => [b.id, b]));
  const ids = [...new Set([...cour.keys(), ...prec.keys()])];
  const lignes = ids.map((id): LigneEcart => {
    const m = cour.get(id) ?? null, m1 = prec.get(id) ?? null, ref = (m ?? m1)!;
    const ecartBrut = r2((m?.brut ?? 0) - (m1?.brut ?? 0)), ecartNet = r2((m?.net ?? 0) - (m1?.net ?? 0)), ecartCout = r2((m?.cout ?? 0) - (m1?.cout ?? 0));
    if (!m1) return { id, nom: ref.nom, service: ref.service, m, m1, ecartBrut, ecartNet, ecartCout, pctNet: null, niveau: "entree", causes: ["Pas de bulletin le mois précédent (entrée ou reprise)"] };
    if (!m) return { id, nom: ref.nom, service: ref.service, m, m1, ecartBrut, ecartNet, ecartCout, pctNet: null, niveau: "sortie", causes: ["Pas de bulletin ce mois-ci (sortie, suspension ou absence de paie)"] };
    const pctNet = m1.net !== 0 ? Math.round((ecartNet / Math.abs(m1.net)) * 1000) / 10 : null;
    const pct = Math.abs(pctNet ?? 100);
    const niveau: NiveauEcart = pct >= s.fort && Math.abs(ecartNet) >= s.montant ? "fort" : pct >= s.pct || Math.abs(ecartNet) >= s.montant ? "a_verifier" : "stable";
    return { id, nom: ref.nom, service: ref.service, m, m1, ecartBrut, ecartNet, ecartCout, pctNet, niveau, causes: niveau === "stable" ? [] : expliquerEcart(m, m1) };
  });
  const ordre: Record<NiveauEcart, number> = { fort: 0, a_verifier: 1, entree: 2, sortie: 3, stable: 4 };
  return lignes.sort((a, b) => ordre[a.niveau] - ordre[b.niveau] || Math.abs(b.ecartNet) - Math.abs(a.ecartNet) || a.nom.localeCompare(b.nom));
}

export function syntheseEcarts(l: LigneEcart[]) {
  const s = (f: (x: LigneEcart) => number) => r2(l.reduce((t, x) => t + f(x), 0));
  return {
    brutM: s((x) => x.m?.brut ?? 0), brutM1: s((x) => x.m1?.brut ?? 0), netM: s((x) => x.m?.net ?? 0), netM1: s((x) => x.m1?.net ?? 0),
    coutM: s((x) => x.m?.cout ?? 0), coutM1: s((x) => x.m1?.cout ?? 0), effectifM: l.filter((x) => x.m).length, effectifM1: l.filter((x) => x.m1).length,
    parNiveau: Object.fromEntries((["fort", "a_verifier", "entree", "sortie", "stable"] as NiveauEcart[]).map((n) => [n, l.filter((x) => x.niveau === n).length])) as Record<NiveauEcart, number>,
  };
}

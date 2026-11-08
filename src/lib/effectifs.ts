import { ageEnAnnees, ancienneteEnMois } from "./gta";

export type PersonneStats = { typeContrat: string; codeService: string; niveauClassification: string; dateNaissance: string; dateEmbauche: string };
export type Compte = { cle: string; n: number };
export type MoyenneAnciennete = { cle: string; n: number; moyenneAnnees: number };

const PRECAIRES = ["CDD", "Stage", "Alternance"];
const arr1 = (x: number) => Math.round(x * 10) / 10;

export function tranchesAge(ages: number[], pas = 5): Compte[] {
  if (!ages.length) return [];
  const min = Math.floor(Math.min(...ages) / pas) * pas, max = Math.floor(Math.max(...ages) / pas) * pas;
  const t: Compte[] = [];
  for (let d = min; d <= max; d += pas) t.push({ cle: `${d}-${d + pas - 1}`, n: ages.filter((a) => a >= d && a < d + pas).length });
  return t;
}

function compter(cles: string[]): Compte[] {
  const m = new Map<string, number>();
  for (const c of cles) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m].map(([cle, n]) => ({ cle, n })).sort((a, b) => b.n - a.n || a.cle.localeCompare(b.cle));
}

function moyennes(p: PersonneStats[], cle: (x: PersonneStats) => string, ref: string): MoyenneAnciennete[] {
  const m = new Map<string, number[]>();
  for (const x of p) m.set(cle(x), [...(m.get(cle(x)) ?? []), Math.max(ancienneteEnMois(x.dateEmbauche, ref), 0) / 12]);
  return [...m].map(([k, v]) => ({ cle: k, n: v.length, moyenneAnnees: arr1(v.reduce((s, y) => s + y, 0) / v.length) })).sort((a, b) => b.moyenneAnnees - a.moyenneAnnees || a.cle.localeCompare(b.cle));
}

/** Statistiques du tableau de bord RH (CDC 8.5). Le taux de précarité = (CDD + Stage + Alternance) / effectif total. */
export function statistiquesEffectifs(p: PersonneStats[], ref: string) {
  const total = p.length;
  const precaires = p.filter((x) => PRECAIRES.includes(x.typeContrat)).length;
  const ages = p.map((x) => ageEnAnnees(x.dateNaissance, ref));
  return {
    total,
    parContrat: compter(p.map((x) => x.typeContrat)),
    parService: compter(p.map((x) => x.codeService)),
    pyramide: tranchesAge(ages, 5),
    ageMoyen: total ? arr1(ages.reduce((s, a) => s + a, 0) / total) : 0,
    ancienneteParService: moyennes(p, (x) => x.codeService, ref),
    ancienneteParClassification: moyennes(p, (x) => x.niveauClassification, ref),
    precaires, tauxPrecaires: total ? arr1((precaires / total) * 100) : 0,
  };
}

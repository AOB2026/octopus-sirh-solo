import { ageEnAnnees } from "./gta";

/** Cartographie des compétences et GPEC : fonctions pures, sans base de données. */
export const SEUIL_RETRAITE = 60; // âge à partir duquel un départ en retraite est à anticiper (l'âge légal est de 64 ans)
export const SEUIL_CRITIQUE = 1; // compétence détenue par au plus 1 personne

export const normaliser = (s: string) => s.trim().replace(/\s+/g, " ");
export const cle = (s: string) => normaliser(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** « Excel|Paie » → ["Excel", "Paie"] (sans doublon, sans vide). */
export function lireCompetences(s: string | null | undefined): string[] {
  const vus = new Set<string>(); const out: string[] = [];
  for (const x of (s ?? "").split(/[|;]/)) { const n = normaliser(x); if (n && !vus.has(cle(n))) { vus.add(cle(n)); out.push(n); } }
  return out;
}

export type Personne = { id: number; nom: string; prenom: string; service: string; poste: string; dateNaissance: string; competences: string[] };

export function cartographie(p: Personne[], ref: string, avecAge: boolean) {
  const parCompetence = new Map<string, { nom: string; personnes: Personne[] }>();
  for (const x of p) for (const c of x.competences) {
    const k = cle(c); const e = parCompetence.get(k) ?? { nom: c, personnes: [] }; e.personnes.push(x); parCompetence.set(k, e);
  }
  const competences = [...parCompetence.values()].map((e) => {
    const parService: Record<string, number> = {};
    for (const x of e.personnes) parService[x.service] = (parService[x.service] ?? 0) + 1;
    const retraite = avecAge ? e.personnes.filter((x) => ageEnAnnees(x.dateNaissance, ref) >= SEUIL_RETRAITE).length : 0;
    return { nom: e.nom, n: e.personnes.length, parService, services: Object.keys(parService).length, retraite, critique: e.personnes.length <= SEUIL_CRITIQUE, fragile: avecAge && retraite > 0 && retraite === e.personnes.length };
  }).sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, "fr"));
  const services = [...new Set(p.map((x) => x.service))].sort();
  return { competences, services, critiques: competences.filter((c) => c.critique), fragiles: competences.filter((c) => c.fragile && !c.critique) };
}

/** Personnes détenant une compétence (recherche insensible à la casse et aux accents). */
export function detenteurs(p: Personne[], recherche: string): Personne[] {
  const k = cle(recherche); if (!k) return [];
  return p.filter((x) => x.competences.some((c) => cle(c).includes(k)));
}

/** Mobilité interne : personnes dont les compétences couvrent au moins la moitié de celles d'une offre. */
export function correspondances(requises: string[], p: Personne[], seuil = 0.5): { personne: Personne; communes: string[]; manquantes: string[]; score: number }[] {
  if (requises.length === 0) return [];
  const rk = requises.map(cle);
  return p.map((x) => {
    const mes = new Set(x.competences.map(cle));
    const communes = requises.filter((_, i) => mes.has(rk[i]));
    return { personne: x, communes, manquantes: requises.filter((_, i) => !mes.has(rk[i])), score: communes.length / requises.length };
  }).filter((m) => m.score >= seuil).sort((a, b) => b.score - a.score || a.personne.nom.localeCompare(b.personne.nom, "fr"));
}

/** Personnes proches de la retraite (RH uniquement). */
export const procheRetraite = (p: Personne[], ref: string) => p.filter((x) => ageEnAnnees(x.dateNaissance, ref) >= SEUIL_RETRAITE).sort((a, b) => a.dateNaissance.localeCompare(b.dateNaissance));

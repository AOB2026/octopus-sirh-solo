/** Règles des entretiens et de la performance : calculs purs, sans base de données. */
export const TYPES_ENTRETIEN = ["annuel", "professionnel", "mi_annee"] as const;
export type TypeEntretien = (typeof TYPES_ENTRETIEN)[number];
export const LIBELLE_TYPE: Record<TypeEntretien, string> = { annuel: "Entretien annuel d'évaluation", professionnel: "Entretien professionnel", mi_annee: "Point de mi-année" };

export const STATUTS_CAMPAGNE = ["Brouillon", "Ouverte", "Clôturée"] as const;

export const STATUTS_ENTRETIEN = ["brouillon", "en_cours", "soumis", "signe"] as const;
export type StatutEntretien = (typeof STATUTS_ENTRETIEN)[number];
export const LIBELLE_STATUT: Record<StatutEntretien, string> = { brouillon: "À préparer", en_cours: "En cours", soumis: "À signer", signe: "Signé" };
export const COULEUR_STATUT: Record<StatutEntretien, string> = { brouillon: "gris", en_cours: "orange", soumis: "bleu", signe: "vert" };

export const NOTES = [
  { valeur: 1, libelle: "Insuffisant" }, { valeur: 2, libelle: "À améliorer" }, { valeur: 3, libelle: "Conforme aux attentes" }, { valeur: 4, libelle: "Dépasse les attentes" },
] as const;
export const libelleNote = (n: number | null) => NOTES.find((x) => x.valeur === n)?.libelle ?? "—";

export const SECTIONS = [
  { cle: "bilanPeriode", titre: "Bilan de la période", aide: "Réalisations, résultats, difficultés rencontrées." },
  { cle: "evaluationCompetences", titre: "Évaluation des compétences", aide: "Compétences maîtrisées, à consolider, à acquérir." },
  { cle: "souhaitsEvolution", titre: "Souhaits d'évolution", aide: "Mobilité, évolution de poste, projet professionnel." },
  { cle: "besoinsFormation", titre: "Besoins de formation", aide: "Formations utiles pour tenir le poste ou évoluer." },
  { cle: "syntheseManager", titre: "Synthèse du manager", aide: "Appréciation générale et priorités pour la période à venir." },
] as const;
export type CleSection = (typeof SECTIONS)[number]["cle"];

export const STATUTS_OBJECTIF = ["en_cours", "atteint", "non_atteint", "abandonne"] as const;
export type StatutObjectif = (typeof STATUTS_OBJECTIF)[number];
export const LIBELLE_OBJECTIF: Record<StatutObjectif, string> = { en_cours: "En cours", atteint: "Atteint", non_atteint: "Non atteint", abandonne: "Abandonné" };

export const motifOk = (m?: string | null) => (m ?? "").trim().length >= 3;

export function validerCampagne(c: { intitule: string; typeEntretien: string; annee: number; dateDebut: string; dateFin: string }): string | null {
  if (c.intitule.trim().length < 3) return "L'intitulé de la campagne est obligatoire.";
  if (!(TYPES_ENTRETIEN as readonly string[]).includes(c.typeEntretien)) return "Type d'entretien inconnu.";
  if (!Number.isInteger(c.annee) || c.annee < 2000 || c.annee > 2100) return "Année invalide.";
  if (!c.dateDebut || !c.dateFin) return "Les dates de la campagne sont obligatoires.";
  if (c.dateFin < c.dateDebut) return "La date de fin ne peut pas précéder la date de début.";
  return null;
}

/** L'entretien peut être soumis quand toutes les sections sont renseignées, avec une note et une date. */
export function manques(e: Partial<Record<CleSection, string | null>> & { noteGlobale?: number | null; dateEntretien?: string | null }): string[] {
  const m: string[] = [];
  if (!e.dateEntretien) m.push("la date de l'entretien");
  for (const s of SECTIONS) if (!(e[s.cle] ?? "").trim()) m.push(`« ${s.titre} »`);
  if (!e.noteGlobale || e.noteGlobale < 1 || e.noteGlobale > 4) m.push("la note globale");
  return m;
}

export function validerObjectif(o: { intitule: string; echeance: string }, ref: string): string | null {
  if (o.intitule.trim().length < 3) return "L'intitulé de l'objectif est obligatoire.";
  if (!o.echeance) return "L'échéance est obligatoire.";
  if (o.echeance < ref) return "L'échéance ne peut pas être dans le passé.";
  return null;
}

/** Un objectif est en retard s'il est en cours et son échéance est dépassée. */
export const objectifEnRetard = (o: { statut: string; echeance: string }, ref: string) => o.statut === "en_cours" && o.echeance < ref;

/* ===== Matrice 9-box : performance (note 1-4 → 3 niveaux) × potentiel (1-3) ===== */
export const niveauPerformance = (note: number): 1 | 2 | 3 => (note <= 2 ? 1 : note === 3 ? 2 : 3);
export const LIBELLE_POTENTIEL = ["", "Potentiel limité", "Potentiel confirmé", "Fort potentiel"] as const;
export const LIBELLE_PERF = ["", "Performance à renforcer", "Performance solide", "Performance remarquable"] as const;
/** Nom de chaque case, indexé [potentiel][performance]. */
const CASES: Record<number, Record<number, string>> = {
  3: { 1: "Talent à clarifier", 2: "Futur leader", 3: "Star" },
  2: { 1: "Dilemme", 2: "Pilier", 3: "Haute performance" },
  1: { 1: "À accompagner", 2: "Expert fiable", 3: "Expert reconnu" },
};
export const nomCase = (potentiel: number, performance: number) => CASES[potentiel]?.[performance] ?? "—";

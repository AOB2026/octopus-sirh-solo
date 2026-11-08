import { ajouterMois } from "./alertes";

/** Suivi des visites médicales (CDC 8.6). Hypothèse pédagogique : prochaine échéance = dernière visite + 5 ans, quel que soit le type. */
export const TYPES_VISITE = ["embauche", "périodique", "reprise"] as const;
export type TypeVisite = (typeof TYPES_VISITE)[number];
export const PERIODICITE_ANNEES = 5;
export const FENETRE_JOURS = 90;

export const prochaineEcheance = (derniere: string) => ajouterMois(derniere, PERIODICITE_ANNEES * 12);

const diff = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);

export type StatutVisite = "jamais" | "en_retard" | "a_planifier" | "a_jour";
export type EtatVisite = { statut: StatutVisite; derniere: string | null; type: TypeVisite | null; echeance: string | null; joursRestants: number | null };

/** « jamais » : aucune visite enregistrée ; « en_retard » : échéance dépassée ; « a_planifier » : échéance dans les 90 jours. */
export function etatVisite(derniere: { date: string; type: TypeVisite } | null, ref: string): EtatVisite {
  if (!derniere) return { statut: "jamais", derniere: null, type: null, echeance: null, joursRestants: null };
  const echeance = prochaineEcheance(derniere.date), j = diff(ref, echeance);
  return { statut: j < 0 ? "en_retard" : j <= FENETRE_JOURS ? "a_planifier" : "a_jour", derniere: derniere.date, type: derniere.type, echeance, joursRestants: j };
}

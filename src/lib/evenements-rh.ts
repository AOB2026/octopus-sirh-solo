import { ajouterJours } from "./gta";
import { finPeriodeEssai } from "./alertes";
import type { Evenement } from "./calendrier-equipe";

/** Événements RH d'une personne : anniversaires d'ancienneté marquants, fin de période d'essai, fin de contrat. Fonctions pures. */
export type FicheEvenement = { id: number; prenom: string; nom: string; typeContrat: string; niveauClassification: string; dateEmbauche: string; dateFinContrat: string | null };

/** Jalons d'ancienneté retenus : 1 an, puis tous les 5 ans. */
export const estJalon = (annees: number) => annees === 1 || (annees >= 5 && annees % 5 === 0);

/** Date anniversaire de l'embauche dans une année donnée (le 29 février devient le 28 les années non bissextiles). */
export function anniversaire(embauche: string, annee: number): string {
  const [, m, j] = embauche.split("-");
  if (m === "02" && j === "29") { const bissextile = (annee % 4 === 0 && annee % 100 !== 0) || annee % 400 === 0; return `${annee}-02-${bissextile ? "29" : "28"}`; }
  return `${annee}-${m}-${j}`;
}

export function evenementsRH(f: FicheEvenement, debut: string, fin: string): Evenement[] {
  const nom = `${f.prenom} ${f.nom}`, court = `${f.prenom} ${f.nom[0]}.`;
  const out: Evenement[] = [];
  const base = { categorie: "evenement_rh" as const, attente: false };
  for (let a = Number(debut.slice(0, 4)); a <= Number(fin.slice(0, 4)); a++) {
    const d = anniversaire(f.dateEmbauche, a), n = a - Number(f.dateEmbauche.slice(0, 4));
    if (n >= 1 && estJalon(n) && d >= debut && d <= fin && (!f.dateFinContrat || d <= f.dateFinContrat))
      out.push({ ...base, classe: "rh", dateDebut: d, dateFin: d, texte: `${court} · ${n} an${n > 1 ? "s" : ""}`, detail: `${nom} : ${n} an${n > 1 ? "s" : ""} d'ancienneté` });
  }
  const essai = finPeriodeEssai({ typeContrat: f.typeContrat, niveauClassification: f.niveauClassification, dateEmbauche: f.dateEmbauche });
  if (essai && essai >= debut && essai <= fin) out.push({ ...base, classe: "rh", dateDebut: essai, dateFin: essai, texte: `${court} · fin d'essai`, detail: `${nom} : fin de période d'essai` });
  if (f.dateFinContrat && f.dateFinContrat >= debut && f.dateFinContrat <= fin) out.push({ ...base, classe: "rh", dateDebut: f.dateFinContrat, dateFin: f.dateFinContrat, texte: `${court} · fin ${f.typeContrat}`, detail: `${nom} : fin de contrat (${f.typeContrat})` });
  return out;
}

/** Fenêtre « prochains jours » à partir d'une date de référence. */
export const fenetre = (ref: string, jours: number) => [ref, ajouterJours(ref, jours)] as const;

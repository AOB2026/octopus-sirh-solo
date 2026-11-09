import { ajouterJours } from "./gta";

/** Checklist de départ : modèle de tâches et état d'avancement. Fonctions pures. */
export const RESPONSABLES = ["RH", "Manager", "IT", "Collaborateur"] as const;
export type Responsable = (typeof RESPONSABLES)[number];

export function tachesDepart(dateSortie: string): { libelle: string; responsable: Responsable; echeance: string }[] {
  return [
    { libelle: "Entretien de départ", responsable: "RH", echeance: ajouterJours(dateSortie, -7) },
    { libelle: "Transmission des dossiers et missions en cours", responsable: "Manager", echeance: ajouterJours(dateSortie, -3) },
    { libelle: "Restitution du matériel (ordinateur, badge, clés)", responsable: "Collaborateur", echeance: dateSortie },
    { libelle: "Désactivation des accès informatiques", responsable: "IT", echeance: dateSortie },
    { libelle: "Solde de tout compte et dernier bulletin de paie", responsable: "RH", echeance: dateSortie },
    { libelle: "Remise des documents de fin de contrat", responsable: "RH", echeance: dateSortie },
    { libelle: "Désactivation du compte Octopus (menu Comptes)", responsable: "RH", echeance: dateSortie },
  ];
}

export type Tache = { fait: boolean; echeance: string | null };
export function avancement(l: Tache[], ref: string): { faites: number; total: number; enRetard: number; pct: number } {
  const faites = l.filter((t) => t.fait).length;
  return { faites, total: l.length, enRetard: l.filter((t) => !t.fait && t.echeance !== null && t.echeance < ref).length, pct: l.length ? Math.round((faites / l.length) * 100) : 0 };
}

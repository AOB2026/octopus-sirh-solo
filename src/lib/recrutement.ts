import { ajouterJours } from "./gta";
import { joursEntre } from "./formation";

/** Règles du recrutement : calculs purs, sans base de données. */
export const STATUTS_OFFRE = ["Brouillon", "Publiée", "Pourvue", "Annulée"] as const;
export type StatutOffre = (typeof STATUTS_OFFRE)[number];
export const TYPES_CONTRAT = ["CDI", "CDD", "Alternance", "Intérim", "Stage"] as const;
export const SOURCES = ["Site carrière", "LinkedIn", "Indeed", "Cooptation", "Candidature spontanée", "Cabinet", "Autre"] as const;

export const ETAPES = ["nouveau", "preselectionne", "entretien_planifie", "offre_envoyee", "integre", "refuse"] as const;
export type Etape = (typeof ETAPES)[number];
export const LIBELLE_ETAPE: Record<Etape, string> = {
  nouveau: "Nouveau", preselectionne: "Présélectionné", entretien_planifie: "Entretien planifié", offre_envoyee: "Offre envoyée", integre: "Intégré", refuse: "Refusé",
};
export const COULEUR_ETAPE: Record<Etape, string> = { nouveau: "gris", preselectionne: "bleu", entretien_planifie: "orange", offre_envoyee: "orange", integre: "vert", refuse: "rouge" };
/** Colonnes du Kanban, dans l'ordre du parcours. */
export const COLONNES: Etape[] = ["nouveau", "preselectionne", "entretien_planifie", "offre_envoyee", "integre", "refuse"];
export const ACTIVES_ETAPES: Etape[] = ["nouveau", "preselectionne", "entretien_planifie", "offre_envoyee"];
export const RAPPEL_ENTRETIEN_JOURS = 7;

/** Étape suivante dans le parcours (null si terminal). */
export function etapeSuivante(e: Etape): Etape | null {
  const i = ACTIVES_ETAPES.indexOf(e);
  if (i < 0) return null;
  return i + 1 < ACTIVES_ETAPES.length ? ACTIVES_ETAPES[i + 1] : "integre";
}

/** Étapes réservées aux RH : l'envoi de l'offre et l'intégration engagent l'entreprise. */
export const ETAPES_RH: Etape[] = ["offre_envoyee", "integre"];

export const motifOk = (m?: string | null) => (m ?? "").trim().length >= 3;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
export const decouper = (s: string | null | undefined) => (s ?? "").split(/[|;,]/).map((x) => x.trim()).filter(Boolean);

/** Compare les compétences du candidat à celles attendues par l'offre. */
export function adequation(attendues: string | null | undefined, candidat: string | null | undefined): { couvertes: string[]; manquantes: string[]; score: number | null } {
  const att = decouper(attendues), cand = decouper(candidat).map(norm);
  if (att.length === 0) return { couvertes: [], manquantes: [], score: null };
  const couvertes = att.filter((a) => cand.some((c) => c === norm(a) || c.includes(norm(a)) || norm(a).includes(c)));
  const manquantes = att.filter((a) => !couvertes.includes(a));
  return { couvertes, manquantes, score: Math.round((couvertes.length / att.length) * 100) };
}

export function validerOffre(o: { intitule: string; codeService: string; typeContrat: string; nbPostes: number }): string | null {
  if (o.intitule.trim().length < 3) return "L'intitulé du poste est obligatoire (3 caractères minimum).";
  if (!o.codeService.trim()) return "Le service est obligatoire.";
  if (!(TYPES_CONTRAT as readonly string[]).includes(o.typeContrat)) return "Type de contrat inconnu.";
  if (!Number.isInteger(o.nbPostes) || o.nbPostes < 1 || o.nbPostes > 50) return "Le nombre de postes doit être compris entre 1 et 50.";
  return null;
}

export function validerCandidat(c: { prenom: string; nom: string; email?: string; telephone?: string; cvUrl?: string }): string | null {
  if (!c.prenom.trim() || !c.nom.trim()) return "Le nom et le prénom sont obligatoires.";
  if (c.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) return "Adresse e-mail invalide.";
  if (c.telephone?.trim() && !/^[0-9+().\s-]{6,20}$/.test(c.telephone.trim())) return "Numéro de téléphone invalide.";
  if (c.cvUrl?.trim() && !/^https?:\/\/\S+$/i.test(c.cvUrl.trim())) return "Le lien du CV doit commencer par http:// ou https://.";
  return null;
}

/** Heure HH:MM valide (00:00 à 23:59). */
export const heureValide = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

/** Entretien dans la fenêtre de rappel (aujourd'hui inclus, 7 jours). */
export function dansLaFenetre(dateEntretien: string, ref: string): boolean {
  const j = joursEntre(ref, dateEntretien);
  return j >= 0 && j <= RAPPEL_ENTRETIEN_JOURS;
}

export const CHECKLIST_ACCUEIL: { libelle: string; responsable: "RH" | "Manager" | "IT" | "Collaborateur"; delaiJours: number }[] = [
  { libelle: "Signer le contrat de travail et les annexes", responsable: "RH", delaiJours: -5 },
  { libelle: "Effectuer la déclaration préalable à l'embauche (DPAE)", responsable: "RH", delaiJours: -2 },
  { libelle: "Transmettre les pièces administratives (identité, RIB, attestation de sécurité sociale)", responsable: "Collaborateur", delaiJours: -3 },
  { libelle: "Planifier la visite d'information et de prévention", responsable: "RH", delaiJours: 0 },
  { libelle: "Préparer le poste de travail et le matériel", responsable: "IT", delaiJours: -2 },
  { libelle: "Créer les comptes et accès (messagerie, SIRH, applications métier)", responsable: "IT", delaiJours: -1 },
  { libelle: "Organiser l'accueil et la présentation de l'équipe", responsable: "Manager", delaiJours: 0 },
  { libelle: "Remettre le livret d'accueil et le règlement intérieur", responsable: "RH", delaiJours: 0 },
  { libelle: "Définir les objectifs de la période d'essai", responsable: "Manager", delaiJours: 7 },
  { libelle: "Planifier les formations obligatoires (sécurité, habilitations)", responsable: "RH", delaiJours: 14 },
  { libelle: "Point de fin de période d'essai", responsable: "Manager", delaiJours: 60 },
];

export function echeanceTache(dateIntegration: string, delaiJours: number) { return ajouterJours(dateIntegration, delaiJours); }

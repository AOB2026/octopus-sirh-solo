/** Démarches RH en libre-service : types et validations. Fonctions pures. */
export const TYPES_DEMANDE = {
  attestation_travail: { libelle: "Attestation de travail", auto: true, aide: "Document attestant de votre emploi dans l'entreprise (banque, bailleur, administration)." },
  attestation_salaire: { libelle: "Attestation de salaire", auto: true, aide: "Document indiquant votre rémunération brute mensuelle." },
  rgpd: { libelle: "Exercice de mes droits RGPD", auto: false, aide: "Accès, rectification, effacement, limitation, opposition ou portabilité de vos données. Réponse sous un mois (article 12 du RGPD)." },
  autre: { libelle: "Autre demande", auto: false, aide: "Question ou demande libre adressée aux RH (mise à jour de vos informations, justificatif…)." },
} as const;
export type TypeDemande = keyof typeof TYPES_DEMANDE;

export const STATUTS_DEMANDE = ["soumise", "traitee", "refusee", "annulee"] as const;
export type StatutDemande = (typeof STATUTS_DEMANDE)[number];
export const LIBELLE_STATUT_DEMANDE: Record<StatutDemande, string> = { soumise: "En attente", traitee: "Traitée", refusee: "Refusée", annulee: "Annulée" };
export const COULEUR_STATUT_DEMANDE: Record<StatutDemande, string> = { soumise: "orange", traitee: "vert", refusee: "rouge", annulee: "gris" };
export const MAX_EN_ATTENTE_PAR_TYPE = 2;

export const estType = (t: string): t is TypeDemande => Object.hasOwn(TYPES_DEMANDE, t);

export function validerDemande(type: string, commentaire: string): string | null {
  if (!estType(type)) return "Type de demande inconnu.";
  const c = commentaire.trim();
  if (c.length > 500) return "Le commentaire ne peut pas dépasser 500 caractères.";
  if (type === "autre" && c.length < 10) return "Décrivez votre demande en au moins 10 caractères.";
  return null;
}

export function validerTraitement(decision: string, reponse: string, type: TypeDemande): string | null {
  const r = reponse.trim();
  if (r.length > 500) return "La réponse ne peut pas dépasser 500 caractères.";
  if (decision === "refusee" && r.length < 3) return "Un motif est obligatoire pour refuser une demande.";
  if (decision === "traitee" && !TYPES_DEMANDE[type].auto && r.length < 3) return "Rédigez une réponse pour la personne.";
  if (decision !== "traitee" && decision !== "refusee") return "Décision inconnue.";
  return null;
}

/**
 * Guichet RH : types de demandes, statuts et règles de passage d'un statut à l'autre. Fonctions pures.
 * Deux familles : les demandes traitées par un gestionnaire RH, et les demandes « automatisables » que le robot contrôle puis exécute dans le SIRH.
 */
export type Role = "RH_ADMIN" | "MANAGER" | "COLLABORATEUR";

export const TYPES = {
  cycle_horaire: { libelle: "Changement de cycle horaire", automatisable: true, roles: ["MANAGER", "RH_ADMIN"] as Role[], delaiJours: 2, aide: "Pour un ou plusieurs membres de votre équipe. Le robot contrôle la demande puis l'applique dans le SIRH." },
  question_paie: { libelle: "Question sur la paie", automatisable: false, roles: ["COLLABORATEUR", "MANAGER", "RH_ADMIN"] as Role[], delaiJours: 3, aide: "Bulletin, prime, retenue, prélèvement à la source…" },
  attestation: { libelle: "Demande d'attestation ou de document", automatisable: false, roles: ["COLLABORATEUR", "MANAGER", "RH_ADMIN"] as Role[], delaiJours: 3, aide: "Attestation employeur, de salaire, certificat…" },
  donnees_personnelles: { libelle: "Mise à jour de données personnelles", automatisable: false, roles: ["COLLABORATEUR", "MANAGER", "RH_ADMIN"] as Role[], delaiJours: 5, aide: "Adresse, coordonnées bancaires, situation familiale… Ne saisissez jamais un IBAN complet ici : un gestionnaire vous recontactera." },
  autre: { libelle: "Autre demande RH", automatisable: false, roles: ["COLLABORATEUR", "MANAGER", "RH_ADMIN"] as Role[], delaiJours: 5, aide: "Toute autre question pour le service RH." },
} as const;
export type TypeTicket = keyof typeof TYPES;
export const estType = (t: string): t is TypeTicket => t in TYPES;

export const STATUTS = {
  nouveau: { libelle: "Nouveau", couleur: "bleu", ouvert: true },
  a_completer: { libelle: "À corriger par le demandeur", couleur: "orange", ouvert: true },
  a_valider: { libelle: "À valider par les RH", couleur: "orange", ouvert: true },
  a_executer: { libelle: "En attente du robot", couleur: "bleu", ouvert: true },
  en_cours: { libelle: "En cours de traitement", couleur: "bleu", ouvert: true },
  echec: { libelle: "Échec du robot : reprise manuelle", couleur: "rouge", ouvert: true },
  traite: { libelle: "Traité", couleur: "vert", ouvert: false },
  rejete: { libelle: "Rejeté", couleur: "gris", ouvert: false },
  annule: { libelle: "Annulé", couleur: "gris", ouvert: false },
} as const;
export type Statut = keyof typeof STATUTS;

export const MOTIFS_CYCLE = ["Réorganisation de l'équipe", "Demande du salarié", "Saisonnalité de l'activité", "Remplacement temporaire", "Retour à l'horaire habituel", "Autre"] as const;
export type DonneesCycle = { collaborateurs: { id: number; nom: string }[]; codeCycle: string; libelleCycle: string; dateEffet: string; motif: string };

export type Mode = "supervise" | "automatique";
export const TENTATIVES_MAX = 5;

/** Vérifie la forme d'une demande de cycle horaire (le fond est contrôlé par le SIRH). */
export function verifierDonneesCycle(d: DonneesCycle): string | null {
  if (!Array.isArray(d.collaborateurs) || d.collaborateurs.length === 0) return "Choisissez au moins un collaborateur.";
  if (d.collaborateurs.length > 50) return "50 collaborateurs au maximum par demande.";
  if (d.collaborateurs.some((c) => !Number.isInteger(c.id))) return "Collaborateur invalide.";
  if (!d.codeCycle) return "Choisissez le cycle horaire souhaité.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dateEffet) || Number.isNaN(Date.parse(d.dateEffet))) return "Indiquez la date d'effet.";
  if (!d.motif.trim()) return "Indiquez le motif du changement.";
  return null;
}

export const numeroTicket = (annee: number, rang: number) => `GRH-${annee}-${String(rang).padStart(4, "0")}`;
export function titreCycle(d: DonneesCycle): string {
  const qui = d.collaborateurs.length === 1 ? d.collaborateurs[0].nom : `${d.collaborateurs.length} collaborateurs`;
  return `Cycle ${d.codeCycle} pour ${qui} au ${d.dateEffet.split("-").reverse().join("/")}`;
}

// ───────────── Actions humaines ─────────────
export type Action = "valider" | "rejeter" | "prendre" | "clore" | "annuler" | "corriger" | "relancer" | "clore_manuellement";
export const LIBELLE_ACTION: Record<Action, string> = {
  valider: "Valider : le robot peut exécuter", rejeter: "Rejeter la demande", prendre: "Prendre en charge", clore: "Répondre et clore", annuler: "Annuler ma demande",
  corriger: "Corriger et renvoyer", relancer: "Relancer le robot", clore_manuellement: "Clore : traité à la main dans le SIRH",
};
type Ctx = { role: Role; estDemandeur: boolean; type: TypeTicket; statut: Statut };

/** Actions qu'une personne peut faire sur un ticket, selon son rôle et l'état du ticket. */
export function actionsPossibles(c: Ctx): Action[] {
  const a: Action[] = [];
  const rh = c.role === "RH_ADMIN", auto = TYPES[c.type].automatisable;
  if (!STATUTS[c.statut].ouvert) return a;
  if (rh) {
    if (c.statut === "a_valider") a.push("valider");
    if (!auto && c.statut === "nouveau") a.push("prendre");
    if (!auto && (c.statut === "nouveau" || c.statut === "en_cours")) a.push("clore");
    if (c.statut === "echec") a.push("relancer", "clore_manuellement");
    if (c.statut !== "a_executer") a.push("rejeter");
  }
  if (c.estDemandeur) {
    if (c.statut === "a_completer") a.push("corriger");
    if (c.statut === "nouveau" || c.statut === "a_completer" || c.statut === "a_valider") a.push("annuler");
  }
  return a;
}
/** Statut atteint après une action humaine (l'autorisation est vérifiée avant par actionsPossibles). */
export const APRES_ACTION: Record<Action, Statut> = { valider: "a_executer", rejeter: "rejete", prendre: "en_cours", clore: "traite", annuler: "annule", corriger: "nouveau", relancer: "a_executer", clore_manuellement: "traite" };
export const ACTIONS_AVEC_TEXTE: Action[] = ["rejeter", "clore", "clore_manuellement"];

// ───────────── Compte rendu du robot ─────────────
export type Phase = "controle" | "execution";
export type Issue = "ok" | "refus" | "erreur_technique";
export type RapportRobot = { phase: Phase; issue: Issue; resume: string; details: string[]; alertes: string[]; dejaTraite?: boolean; date?: string };

/** Statut du ticket après le passage du robot. Renvoie null si le compte rendu ne correspond pas à l'état du ticket (il est alors ignoré). */
export function apresRobot(statut: Statut, r: Pick<RapportRobot, "phase" | "issue">, mode: Mode, tentatives: number): { statut: Statut; tentatives: number } | null {
  if (r.phase === "controle" && statut !== "nouveau") return null;
  if (r.phase === "execution" && statut !== "a_executer") return null;
  if (r.issue === "erreur_technique") return tentatives + 1 >= TENTATIVES_MAX ? { statut: "echec", tentatives: tentatives + 1 } : { statut, tentatives: tentatives + 1 };
  if (r.issue === "refus") return { statut: "a_completer", tentatives: 0 };
  if (r.phase === "controle") return { statut: mode === "automatique" ? "a_executer" : "a_valider", tentatives: 0 };
  return { statut: "traite", tentatives: 0 };
}

/** Échéance cible : n jours ouvrés (lundi à vendredi) après la date de création. */
export function echeance(creation: string, joursOuvres: number): string {
  const d = new Date(creation + "T00:00:00Z");
  let n = joursOuvres;
  while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); const j = d.getUTCDay(); if (j !== 0 && j !== 6) n--; }
  return d.toISOString().slice(0, 10);
}
export const frDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

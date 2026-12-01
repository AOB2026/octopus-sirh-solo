/**
 * Gestion des badgeuses (lot 83) : règles pures, sans base de données.
 * Chaque site opérationnel (entrepôt, magasin) a au plus 2 badgeuses ; le siège n'en a aucune (population exclusivement cadre).
 */
import { ETABLISSEMENTS, type Etablissement } from "./organisation";

export const NB_MAX_BADGEUSES_PAR_SITE = 2;
export const STATUTS_BADGEUSE = ["ACTIVE", "INACTIVE"] as const;
export type StatutBadgeuse = (typeof STATUTS_BADGEUSE)[number];
export const LIBELLE_STATUT_BADGEUSE: Record<StatutBadgeuse, string> = { ACTIVE: "Active", INACTIVE: "Inactive" };

export const MESSAGE_SIEGE = "Aucune badgeuse requise pour cet établissement. La population du siège est exclusivement cadre et n'est pas soumise au badgeage.";
export const MESSAGE_SIEGE_COURT = "Aucune badgeuse requise : population exclusivement cadre";

export function typeSite(libelle: string): "Siège" | "Entrepôt" | "Magasin" {
  if (/^Siège/i.test(libelle)) return "Siège";
  if (/^Entrepôt/i.test(libelle)) return "Entrepôt";
  return "Magasin";
}
/** Le siège n'est pas soumis au badgeage. */
export const soumisAuBadgeage = (libelle: string) => typeSite(libelle) !== "Siège";

/** Référentiel à charger en base, tiré de la liste unique ETABLISSEMENTS. */
export const REFERENTIEL_ETABLISSEMENTS = ETABLISSEMENTS.map((libelle, i) => ({ libelle, typeSite: typeSite(libelle), badgeage: soumisAuBadgeage(libelle), ordre: i + 1 }));

/** Données de démonstration : exactement 6 badgeuses actives, 2 par site opérationnel. */
export const BADGEUSES_DEMO: { nom: string; etablissement: Etablissement }[] = [
  { nom: "GON-BAD-01", etablissement: "Entrepôt de Gonesse" }, { nom: "GON-BAD-02", etablissement: "Entrepôt de Gonesse" },
  { nom: "MON-BAD-01", etablissement: "Magasin de Montreuil" }, { nom: "MON-BAD-02", etablissement: "Magasin de Montreuil" },
  { nom: "VEL-BAD-01", etablissement: "Magasin de Vélizy" }, { nom: "VEL-BAD-02", etablissement: "Magasin de Vélizy" },
];

/** Nom normalisé : majuscules, sans espaces autour ; lettres, chiffres et tirets (ex. GON-BAD-03). */
export const normaliserNom = (nom: string) => nom.trim().toUpperCase();
export const nomValide = (nom: string) => /^[A-Z0-9][A-Z0-9-]{1,29}$/.test(nom);

/** Contrôle d'ajout d'une badgeuse sur un site : renvoie le message d'erreur, ou null si l'ajout est possible. */
export function controleAjout(site: { libelle: string; badgeage: boolean }, nbExistantes: number): string | null {
  if (!site.badgeage) return `${site.libelle} : ${MESSAGE_SIEGE}`;
  if (nbExistantes >= NB_MAX_BADGEUSES_PAR_SITE) return `${site.libelle} a déjà ${nbExistantes} badgeuses : ${NB_MAX_BADGEUSES_PAR_SITE} au plus par site.`;
  return null;
}

export type Indicateurs = { total: number; actives: number; inactives: number; sitesEquipes: number; sitesSans: number };
export function indicateurs(badgeuses: { statut: string; etablissementId: number }[], sites: { id: number }[]): Indicateurs {
  const equipes = new Set(badgeuses.map((b) => b.etablissementId));
  return {
    total: badgeuses.length, actives: badgeuses.filter((b) => b.statut === "ACTIVE").length, inactives: badgeuses.filter((b) => b.statut === "INACTIVE").length,
    sitesEquipes: sites.filter((s) => equipes.has(s.id)).length, sitesSans: sites.filter((s) => !equipes.has(s.id)).length,
  };
}

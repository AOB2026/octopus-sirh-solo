/**
 * Référentiel d'organisation (lot 49), FICTIF et déduit des données du fichier source qui n'ont ni établissement ni société :
 * établissement (localisation), société, BU et CSP sont calculés à partir du service, de la classification et du numéro.
 * En production, ces attributs viendraient du poste (module Entrée) ou du référentiel de structure.
 */
export type Csp = "Cadre" | "Agent de maîtrise" | "Employé";
export const CSPS: Csp[] = ["Cadre", "Agent de maîtrise", "Employé"];
export function csp(niveauClassification: string): Csp {
  if (/^cadre/i.test(niveauClassification)) return "Cadre";
  if (/^tam/i.test(niveauClassification)) return "Agent de maîtrise";
  return "Employé";
}
export const ETABLISSEMENTS = ["Siège (Paris 8e)", "Entrepôt de Gonesse", "Magasin de Montreuil", "Magasin de Vélizy"] as const;
export type Etablissement = (typeof ETABLISSEMENTS)[number];
export function etablissement(codeService: string, id: number): Etablissement {
  if (codeService === "LOG") return "Entrepôt de Gonesse";
  if (codeService === "VENTES") return id % 2 === 0 ? "Magasin de Montreuil" : "Magasin de Vélizy";
  return "Siège (Paris 8e)";
}
export const SOCIETES = ["Nereis Distribution", "Nereis Logistique"] as const;
/** Anciens noms (avant le renommage en Nereis) : utilisés pour relire les filtres déjà enregistrés. */
export const societeActuelle = (s: string): string => s.replace(/^Octopus (Distribution|Logistique)$/, "Nereis $1");
export type Societe = (typeof SOCIETES)[number];
export const societe = (codeService: string): Societe => (codeService === "LOG" ? "Nereis Logistique" : "Nereis Distribution");
export function bu(codeService: string): string {
  if (["VENTES", "MKT", "ACHAT"].includes(codeService)) return "Commerce";
  if (codeService === "LOG") return "Supply chain";
  return "Fonctions support";
}
type C = { idCollaborateur: number; codeService: string; niveauClassification: string };
export const organisationDe = (c: C) => ({ csp: csp(c.niveauClassification), etablissement: etablissement(c.codeService, c.idCollaborateur), societe: societe(c.codeService), bu: bu(c.codeService) });

/** Filtre commun (calendrier, tableau de bord, organigramme). Une valeur vide ne filtre pas. */
export type FiltreOrga = { service?: string; etablissement?: string; csp?: string; societe?: string; manager?: number };
export function correspond(c: C & { idManager?: number | null }, f: FiltreOrga): boolean {
  const o = organisationDe(c);
  return (!f.service || c.codeService === f.service) && (!f.etablissement || o.etablissement === f.etablissement) && (!f.csp || o.csp === f.csp)
    && (!f.societe || o.societe === societeActuelle(f.societe)) && (!f.manager || c.idManager === f.manager);
}

/** Ligne professionnelle FICTIVE (standard + poste) : l'organigramme n'affiche jamais le numéro personnel (RGPD). */
export const telephonePro = (id: number) => `01 84 60 ${String(10 + (id % 90)).padStart(2, "0")} ${String(id % 100).padStart(2, "0")}`;
export const initiales = (prenom: string, nom: string) => `${prenom.trim()[0] ?? ""}${nom.trim()[0] ?? ""}`.toUpperCase();

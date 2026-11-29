import type { FicheEmploi } from "./entree";

/** Lot 80 : règles pures du module Entrée (offre depuis une position, affectation, onboarding). */

/** Motifs proposés quand on change la position (code poste) d'un salarié. */
export const MOTIFS_AFFECTATION = ["Promotion", "Mobilité interne", "Réorganisation du service", "Changement de classification", "Retour d'absence longue", "Correction d'une erreur de saisie", "Autre"] as const;
export const MOTIF_INITIAL = "Affectation initiale";

/** Checklist d'onboarding : ce qu'il faut faire et préparer avant le premier jour du salarié. */
export const CHECKLIST_ONBOARDING: { cle: string; libelle: string; categorie: string; aide: string }[] = [
  { cle: "dpae", categorie: "Obligations légales", libelle: "Déclaration préalable à l'embauche (DPAE)", aide: "Auprès de l'URSSAF, au plus tôt 8 jours avant l'embauche (art. R1221-5 du Code du travail)." },
  { cle: "registre", categorie: "Obligations légales", libelle: "Inscription au registre unique du personnel", aide: "Dès l'arrivée du salarié." },
  { cle: "visite", categorie: "Obligations légales", libelle: "Visite d'information et de prévention à planifier", aide: "Médecine du travail, dans les 3 mois suivant la prise de poste." },
  { cle: "mutuelle", categorie: "Protection sociale", libelle: "Affiliation à la mutuelle (complémentaire santé)", aide: "Ou recueil de la dispense signée par le salarié." },
  { cle: "prevoyance", categorie: "Protection sociale", libelle: "Affiliation à la prévoyance", aide: "Selon le régime de la catégorie (cadre ou non-cadre)." },
  { cle: "paie", categorie: "Paie", libelle: "Dossier de paie complet", aide: "RIB, numéro de sécurité sociale, taux de prélèvement à la source, titres-restaurant." },
  { cle: "poste", categorie: "Poste de travail", libelle: "Préparation du poste de travail", aide: "Bureau ou poste en magasin, matériel, équipements de protection si besoin." },
  { cle: "acces", categorie: "Poste de travail", libelle: "Comptes informatiques, messagerie et badge d'accès", aide: "Le compte Octopus est créé avec le profil salarié." },
  { cle: "communication", categorie: "Intégration", libelle: "Communication interne de l'arrivée", aide: "Annonce à l'équipe et aux services concernés." },
  { cle: "accueil", categorie: "Intégration", libelle: "Livret d'accueil, règlement intérieur et charte informatique", aide: "À remettre le premier jour." },
  { cle: "parrain", categorie: "Intégration", libelle: "Parrain ou tuteur désigné, programme du premier jour", aide: "Rencontre avec le manager et visite du site." },
];

export type EtatOnboarding = { cle: string; fait: boolean; le?: string; par?: string; note?: string };

/** Fusionne l'état enregistré avec la checklist (les nouveaux éléments apparaissent non faits). */
export function checklistOnboarding(etat: EtatOnboarding[]) {
  const m = new Map(etat.map((x) => [x.cle, x]));
  return CHECKLIST_ONBOARDING.map((t) => ({ ...t, fait: m.get(t.cle)?.fait ?? false, le: m.get(t.cle)?.le, par: m.get(t.cle)?.par }));
}

/** Contrat finalisé : signé par le salarié (et éventuellement profil créé). C'est le moment de préparer l'arrivée. */
export const contratFinalise = (statut: string) => statut === "signe" || statut === "profil_cree";

const puces = (t: string) => t.split(/\n+/).map((l) => l.replace(/^[-•*\s]+/, "").trim()).filter((l) => l.length > 2);

/**
 * Suggestion de texte d'offre rédigée à partir de la fiche de poste (fiche de l'emploi en 4 rubriques, ou texte libre de la position).
 * Le texte est une proposition : il reste entièrement modifiable dans l'offre.
 */
export function suggestionOffre(p: { intitule: string; typeContrat: string; localisation: string; service: string; manager: string | null; salaireMin: number | null; salaireMax: number | null; classification: string },
  fiche: FicheEmploi | null, ficheTexte: string | null, entreprise = "Nereis"): { description: string; competences: string } {
  const contrat = p.typeContrat === "CDI" ? "en CDI" : `en ${p.typeContrat}`;
  const remu = p.salaireMin && p.salaireMax ? `Entre ${p.salaireMin.toLocaleString("fr-FR")} € et ${p.salaireMax.toLocaleString("fr-FR")} € brut annuel, selon profil` : p.salaireMin ? `À partir de ${p.salaireMin.toLocaleString("fr-FR")} € brut annuel` : "Selon profil et grille interne";
  const missions = fiche ? puces(fiche.activites) : ficheTexte ? puces(ficheTexte).slice(0, 6) : [];
  const comp = fiche ? puces(fiche.competences) : [];
  const description = [
    `${entreprise} recrute un(e) ${p.intitule} ${contrat}, basé(e) à ${p.localisation}, au sein du service ${p.service}${p.manager ? ` (rattachement : ${p.manager})` : ""}.`,
    "",
    "Votre mission",
    fiche?.mission?.trim() || `Vous assurez les activités de ${p.intitule.toLowerCase()} au sein de l'équipe.`,
    ...(missions.length ? ["", "Vos activités", ...missions.map((m) => `- ${m}`)] : []),
    ...(comp.length ? ["", "Profil recherché", ...comp.map((m) => `- ${m}`)] : []),
    ...(fiche?.conditions?.trim() ? ["", "Conditions", fiche.conditions.trim()] : []),
    "",
    `Classification : ${p.classification} (convention collective IDCC 2216).`,
    `Rémunération : ${remu}.`,
  ].join("\n");
  return { description: description.slice(0, 4000), competences: comp.map((c) => c.replace(/[|.]+$/g, "").slice(0, 60)).slice(0, 8).join("|") };
}

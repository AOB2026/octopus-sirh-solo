/**
 * Santé et bien-être au travail : prévention des risques psychosociaux (lot 46).
 * Ressources d'écoute vérifiées sur sante.fr et 3114.fr (novembre 2026). Les horaires peuvent évoluer : vérifier sur les sites indiqués.
 */
export type Ressource = { id: string; nom: string; numero?: string; quand: string; pour: string; url: string; urgence?: boolean };
export const RESSOURCES: Ressource[] = [
  { id: "urgence", nom: "Urgences : SAMU 15 ou numéro européen 112", numero: "112", quand: "24 h/24, 7 j/7", pour: "Danger immédiat pour vous ou pour une autre personne.", url: "https://www.sante.fr/trouver-aide-sante-mentale/selon-votre-profil/lignes-ecoute", urgence: true },
  { id: "3114", nom: "3114, numéro national de prévention du suicide", numero: "3114", quand: "24 h/24, 7 j/7, gratuit", pour: "Idées suicidaires, ou inquiétude pour un proche ou un collègue. Des professionnels du soin répondent.", url: "https://3114.fr", urgence: true },
  { id: "croix-rouge", nom: "Croix-Rouge écoute", numero: "0 800 858 858", quand: "Lundi au vendredi 9 h-19 h, week-end 12 h-18 h, gratuit et anonyme", pour: "Besoin de parler : stress, solitude, épuisement, violence.", url: "https://www.croix-rouge.fr/soutien-psychosocial-par-telephone" },
  { id: "ars", nom: "ARS Île-de-France : santé mentale", quand: "Site d'information", pour: "Trouver une consultation, un centre médico-psychologique ou une ligne d'écoute près de chez vous.", url: "https://www.iledefrance.ars.sante.fr" },
  { id: "3919", nom: "3919, Violences Femmes Info", numero: "3919", quand: "24 h/24, 7 j/7, gratuit et anonyme", pour: "Violences sexistes et sexuelles, y compris au travail.", url: "https://arretonslesviolences.gouv.fr" },
  { id: "sante-travail", nom: "Médecine du travail (service de prévention et de santé au travail)", quand: "Sur rendez-vous, demande possible à tout moment", pour: "Vous pouvez demander une visite vous-même, sans passer par votre manager (art. R4624-34 du Code du travail).", url: "https://www.service-public.fr/particuliers/vosdroits/F2211" },
];

export const TYPES_RPS = { harcelement_moral: "Harcèlement moral", harcelement_sexuel: "Harcèlement sexuel ou agissement sexiste", detresse: "Détresse d'un membre de l'équipe", autre: "Autre situation de souffrance au travail" } as const;
export type TypeRps = keyof typeof TYPES_RPS;
export const QUALITES = { victime: "Je suis concerné(e)", temoin: "Je suis témoin", manager: "Manager de la personne" } as const;
export type Qualite = keyof typeof QUALITES;
export const STATUTS_RPS = { recu: "Reçu", pris_en_charge: "Pris en charge par la RH", clos: "Clos" } as const;
export type StatutRps = keyof typeof STATUTS_RPS;

export const CADRE_LEGAL = [
  "Aucun salarié ne doit subir des agissements répétés de harcèlement moral (art. L1152-1) ni de harcèlement sexuel (art. L1153-1) ; celui qui les signale de bonne foi est protégé contre toute sanction (art. L1152-2 et L1153-2).",
  "L'employeur doit protéger la santé physique et mentale des salariés (art. L4121-1) et faire cesser les agissements dès qu'il en a connaissance.",
  "Un référent harcèlement sexuel est désigné par le CSE (art. L2314-1) et, à partir de 250 salariés, par l'employeur (art. L1153-5-1).",
];

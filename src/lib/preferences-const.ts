/** Constantes des préférences (utilisables côté navigateur). */
export type Langue = "fr" | "en";
export const ABONNEMENTS = { actualites: "Actualités de l'entreprise", formations: "Formations à venir", postes: "Postes internes ouverts", seminaires: "Séminaires et événements", securite: "Sécurité (référents incendie, secouristes)" } as const;
export type Abonnement = keyof typeof ABONNEMENTS;
export type Preferences = { langue: Langue; photo: string | null; favoris: string[]; groupesReplies: string[]; voletDroit: boolean; abonnements: Abonnement[] };
export const PREF_DEFAUT: Preferences = { langue: "fr", photo: null, favoris: [], groupesReplies: [], voletDroit: true, abonnements: Object.keys(ABONNEMENTS) as Abonnement[] };


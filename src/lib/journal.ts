/** Journal d'activité : libellés, catégories et résumé lisible du détail. Fonctions pures. */
export const CATEGORIES_JOURNAL = ["Connexions et sécurité", "Absences", "Documents", "Paie", "Recrutement", "Formation", "Entretiens et performance", "Exports et imports", "Administration", "Autre"] as const;
export type CategorieJournal = (typeof CATEGORIES_JOURNAL)[number];

const A: Record<string, [string, CategorieJournal]> = {
  connexion: ["Connexion", "Connexions et sécurité"], connexion_demo: ["Connexion de démonstration", "Connexions et sécurité"],
  actualite_publiee: ["Actualité publiée", "Administration"], rps_signalement: ["Signalement confidentiel (santé au travail)", "Administration"], rps_suivi: ["Suivi d'un signalement confidentiel", "Administration"],
  declaration_deposee: ["Déclaration de changement déposée", "Administration"], declaration_appliquee: ["Déclaration validée et appliquée", "Administration"], declaration_refusee: ["Déclaration refusée", "Administration"],
  mobilite_choix_soumis: ["Choix de mobilité déposé", "Paie"], mobilite_choix_valide: ["Choix de mobilité validé", "Paie"], mobilite_choix_refuse: ["Choix de mobilité refusé", "Paie"], mobilite_actualisation: ["Actualisation des primes carburant", "Paie"],
  poste_cree: ["Poste créé", "Recrutement"], poste_duplique: ["Poste dupliqué", "Recrutement"], poste_statut: ["Statut de poste modifié", "Recrutement"], contrat_cree: ["Contrat d'embauche créé", "Recrutement"], contrat_etape: ["Contrat : étape validée", "Recrutement"], contrat_refuse: ["Contrat refusé", "Recrutement"], contrat_envoye_signature: ["Contrat envoyé en signature", "Recrutement"], contrat_signe_salarie: ["Contrat signé par le salarié", "Recrutement"], profil_cree_depuis_contrat: ["Profil salarié créé (Entrée)", "Recrutement"],
  coffre_invitation: ["Invitation au coffre-fort", "Documents"], coffre_active: ["Coffre-fort activé", "Documents"], coffre_depot_groupe: ["Dépôt groupé dans les coffres-forts", "Documents"],
  paie_controles_datalab: ["Contrôles DataLab exécutés", "Paie"], paie_anomalies_prendre_groupe: ["Anomalies prises en charge (groupé)", "Paie"], paie_anomalies_justifier_groupe: ["Anomalies justifiées (groupé)", "Paie"],
  rdv_propose: ["Rendez-vous proposé", "Administration"], rdv_valide: ["Rendez-vous validé", "Administration"], rdv_modifie: ["Rendez-vous modifié", "Administration"], rdv_reporte: ["Rendez-vous reporté", "Administration"], rdv_annule: ["Rendez-vous supprimé", "Administration"], rps_piece_lue: ["Pièce d'un signalement consultée", "Documents"], pilotage_export_pptx: ["Tableau de bord direction exporté en PowerPoint", "Exports et imports"], effectifs_export_pptx: ["Effectifs exportés en PowerPoint", "Exports et imports"], contrat_modifie: ["Contrat d'embauche modifié", "Recrutement"], contrat_redacteurs: ["Rédacteurs invités sur un contrat", "Recrutement"], contrat_lien_infos_envoye: ["Lien d'informations envoyé au futur salarié", "Recrutement"], contrat_infos_salarie: ["Informations transmises par le futur salarié", "Recrutement"], contrat_envoye_validation: ["Contrat envoyé en validation", "Recrutement"], contrat_commentaire: ["Commentaire sur un contrat", "Recrutement"], poste_fiche: ["Fiche de poste modifiée", "Recrutement"], emploi_cree: ["Code emploi créé", "Recrutement"], emploi_duplique: ["Code emploi dupliqué", "Recrutement"], emploi_fiche: ["Fiche d'emploi modifiée", "Recrutement"], position_creee: ["Position créée", "Recrutement"], contrat_redige: ["Texte du contrat rédigé", "Recrutement"], reporting_cree: ["Rapport créé", "Exports et imports"], reporting_duplique: ["Rapport dupliqué", "Exports et imports"], reporting_modifie: ["Rapport modifié", "Exports et imports"], reporting_supprime: ["Rapport supprimé", "Exports et imports"], reporting_export: ["Rapport exporté en Excel", "Exports et imports"], entretien_enregistrement_propose: ["Enregistrement d'entretien proposé", "Administration"], entretien_consentement: ["Accord à l'enregistrement d'un entretien", "Administration"], entretien_refus: ["Refus de l'enregistrement d'un entretien", "Administration"], entretien_captation: ["Captation d'entretien démarrée", "Administration"], entretien_arret_demande: ["Arrêt de captation demandé", "Administration"], entretien_termine: ["Entretien terminé", "Administration"], entretien_finalise: ["Compte-rendu d'entretien finalisé", "Documents"], entretien_lu: ["Compte-rendu d'entretien lu", "Documents"], entretien_clos: ["Compte-rendu d'entretien versé aux dossiers", "Documents"], charte_rgpd_signee: ["Charte RGPD signée", "Documents"], charte_rgpd_relance: ["Relance de signature de la charte RGPD", "Documents"], rgpd_export_donnees: ["Export de ses données (RGPD)", "Documents"],
  ri_telecharge: ["Règlement intérieur téléchargé", "Documents"], ri_pris_connaissance: ["Prise de connaissance du règlement intérieur", "Documents"], connexion_echec: ["Échec de connexion", "Connexions et sécurité"], session_creee: ["Session de formation créée", "Formation"],
  compte_debloque: ["Compte débloqué", "Connexions et sécurité"], mdp_change: ["Mot de passe modifié", "Connexions et sécurité"], mdp_changement_refuse: ["Changement de mot de passe refusé", "Connexions et sécurité"],
  mdp_reinitialise: ["Mot de passe réinitialisé", "Connexions et sécurité"], role_modifie: ["Rôle modifié", "Administration"],
  absence_soumise: ["Demande d'absence soumise", "Absences"], absence_annulee: ["Demande d'absence annulée", "Absences"], absence_validee: ["Absence validée", "Absences"], absence_refusee: ["Absence refusée", "Absences"],
  document_depose: ["Document déposé", "Documents"], document_genere: ["Document généré", "Documents"], document_supprime: ["Document supprimé", "Documents"], document_telecharge: ["Document téléchargé", "Documents"],
  courrier_genere: ["Courrier généré", "Documents"], modele_courrier_cree: ["Modèle de courrier créé", "Documents"], modele_courrier_modifie: ["Modèle de courrier modifié", "Documents"], modele_courrier_supprime: ["Modèle de courrier supprimé", "Documents"],
  paie_export_csv: ["Export CSV de la paie", "Paie"], paie_import_gta: ["Import des variables GTA", "Paie"], paie_parametres_modifies: ["Paramètres de paie modifiés", "Paie"], paie_periode_ouverte: ["Période de paie ouverte", "Paie"], paie_periode_validee: ["Période de paie validée", "Paie"],
  formation_creee: ["Formation créée", "Formation"], formation_modifiee: ["Formation modifiée", "Formation"], habilitation_creee: ["Habilitation créée", "Formation"], habilitation_obtenue: ["Habilitation obtenue", "Formation"],
  inscription_demandee: ["Inscription à une formation demandée", "Formation"], inscription_annulee: ["Inscription à une formation annulée", "Formation"],
  offre_creee: ["Offre créée", "Recrutement"], offre_modifiee: ["Offre modifiée", "Recrutement"], offre_statut: ["Statut d'offre modifié", "Recrutement"], candidat_ajoute: ["Candidat ajouté", "Recrutement"], candidat_etape: ["Candidat changé d'étape", "Recrutement"],
  candidat_integre: ["Candidat intégré", "Recrutement"], candidat_refuse: ["Candidat refusé", "Recrutement"], entretien_planifie: ["Entretien de recrutement planifié", "Recrutement"],
  campagne_creee: ["Campagne d'entretiens créée", "Entretiens et performance"], campagne_ouverte: ["Campagne ouverte", "Entretiens et performance"], campagne_cloturee: ["Campagne clôturée", "Entretiens et performance"],
  entretien_soumis: ["Entretien soumis", "Entretiens et performance"], entretien_signe: ["Entretien signé", "Entretiens et performance"], entretien_rouvert: ["Entretien rouvert", "Entretiens et performance"],
  objectif_cree: ["Objectif créé", "Entretiens et performance"], potentiel_defini: ["Potentiel défini", "Entretiens et performance"],
  demande_admin_creee: ["Démarche RH déposée", "Documents"], demande_admin_traitee: ["Démarche RH traitée", "Documents"], demande_admin_refusee: ["Démarche RH refusée", "Documents"], demande_admin_annulee: ["Démarche RH annulée", "Documents"],
  offboarding_tache: ["Tâche de départ mise à jour", "Administration"],
  export: ["Export de données", "Exports et imports"], import_csv: ["Import CSV", "Exports et imports"], pilotage_export_csv: ["Export CSV du pilotage", "Exports et imports"], visites_export_csv: ["Export CSV des visites", "Exports et imports"],
  visite_medicale_enregistree: ["Visite médicale enregistrée", "Administration"], sortie_declaree: ["Sortie déclarée", "Administration"], sortie_annulee: ["Sortie annulée", "Administration"], journal_export: ["Export du journal", "Exports et imports"],
};

export const libelleAction = (a: string) => A[a]?.[0] ?? (a.startsWith("entretien_") ? "Entretien de performance" : a.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
export const categorieAction = (a: string): CategorieJournal => A[a]?.[1] ?? (a.startsWith("entretien_") ? "Entretiens et performance" : "Autre");
export const actionsConnues = Object.keys(A);
export const actionsDeCategorie = (c: string): string[] => Object.entries(A).filter(([, v]) => v[1] === c).map(([k]) => k);

const SENSIBLE = /mot.?de.?passe|mdp|hash|token|secret|contenu/i;
/** Résumé du détail JSON : « clé : valeur » séparés par des virgules, sans clé sensible, tronqué. */
export function resumerDetail(d: unknown, max = 160): string {
  if (d === null || d === undefined) return "";
  if (typeof d !== "object") return String(d).slice(0, max);
  const parts = Object.entries(d as Record<string, unknown>).filter(([k, v]) => !SENSIBLE.test(k) && v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k.replace(/_/g, " ")} : ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  const s = parts.join(", ");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

export const horodatage = (d: Date) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });

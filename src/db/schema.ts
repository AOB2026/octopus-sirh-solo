import { sql } from "drizzle-orm";
import {
  pgTable, integer, serial, text, date, numeric, timestamp, boolean, jsonb, customType, uniqueIndex, index, check,
} from "drizzle-orm/pg-core";

/**
 * Collaborateurs : reprend les colonnes du fichier collaborateurs.csv.
 * Remarque : l'e-mail n'est PAS unique ici, car le fichier de test contient
 * deux adresses en double. L'import les signale sans bloquer.
 */
export const collaborateurs = pgTable("collaborateurs", {
  idCollaborateur: integer("id_collaborateur").primaryKey(),
  nom: text("nom").notNull(),
  prenom: text("prenom").notNull(),
  email: text("email").notNull(),
  dateNaissance: date("date_naissance").notNull(),
  dateEmbauche: date("date_embauche").notNull(),
  typeContrat: text("type_contrat").notNull(), // CDI | CDD | Alternance | Stage | Freelance
  codeService: text("code_service").notNull(),
  intitulePoste: text("intitule_poste").notNull(),
  niveauClassification: text("niveau_classification").notNull(),
  salaireBrutMensuel: numeric("salaire_brut_mensuel", { precision: 10, scale: 2 }).notNull(),
  tauxTempsTravail: numeric("taux_temps_travail", { precision: 3, scale: 2 }).notNull(),
  soldeCp: numeric("solde_cp", { precision: 6, scale: 1 }).notNull(),
  soldeRtt: numeric("solde_rtt", { precision: 6, scale: 1 }).notNull(),
  idManager: integer("id_manager"), // vide pour les personnes sans manager
  profilAcces: text("profil_acces").notNull(), // RH_ADMIN | MANAGER | COLLABORATEUR
  niveauFormation: text("niveau_formation"),
  competencesCles: text("competences_cles"), // séparées par |
  dateFinContrat: date("date_fin_contrat"),
  statut: text("statut").notNull().default("en_poste"), // en_poste | sorti
  dateSortie: date("date_sortie"), // renseignée quand une sortie est déclarée (lot 11)
  motifSortie: text("motif_sortie"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Comptes de connexion (lot 1). Le mot de passe n'est jamais stocké en clair. */
export const utilisateurs = pgTable("utilisateurs", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").references(() => collaborateurs.idCollaborateur),
  email: text("email").notNull().unique(),
  motDePasseHash: text("mot_de_passe_hash").notNull(),
  role: text("role").notNull(), // RH_ADMIN | MANAGER | COLLABORATEUR
  actif: boolean("actif").notNull().default(true),
  mdpAChanger: boolean("mdp_a_changer").notNull().default(true), // le mot de passe initial doit être remplacé
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Réglages modifiables (date de référence, seuils d'alerte, etc.). */
export const parametres = pgTable("parametres", {
  cle: text("cle").primaryKey(),
  valeur: text("valeur").notNull(),
  description: text("description"),
});

/** Historique des imports de fichier CSV. */
export const lotsImport = pgTable("lots_import", {
  id: serial("id").primaryKey(),
  nomFichier: text("nom_fichier").notNull(),
  lignesLues: integer("lignes_lues").notNull().default(0),
  lignesImportees: integer("lignes_importees").notNull().default(0),
  lignesRejetees: integer("lignes_rejetees").notNull().default(0),
  rapport: jsonb("rapport"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Qui a fait quoi, quand. Sert aussi à la mention « réalisé par substitution ». */
export const journalAudit = pgTable("journal_audit", {
  id: serial("id").primaryKey(),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  action: text("action").notNull(),
  objet: text("objet"),
  detail: jsonb("detail"),
  parSubstitutionDe: integer("par_substitution_de"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Demandes d'absence (GTA). Le nombre de jours ouvrés est calculé côté serveur et figé à la création. */
export const demandesAbsence = pgTable("demandes_absence", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  type: text("type").notNull(), // CP | RTT | Maladie | Absence non rémunérée | Autre
  dateDebut: date("date_debut").notNull(),
  dateFin: date("date_fin").notNull(),
  jours: numeric("jours", { precision: 5, scale: 1 }).notNull(),
  commentaire: text("commentaire"),
  statut: text("statut").notNull().default("soumise"), // soumise | validee | refusee | annulee
  idDecideur: integer("id_decideur").references(() => utilisateurs.id),
  motifDecision: text("motif_decision"),
  decideLe: timestamp("decide_le", { withTimezone: true }),
  saisiePar: integer("saisie_par").references(() => utilisateurs.id),
  sousType: text("sous_type"), // lot 60 : motif d'un événement familial ou d'une activité syndicale
  idJustificatif: integer("id_justificatif"), // lot 60 : pièce justificative (documents.id) // renseigné quand un administrateur RH a saisi la demande à la place du collaborateur
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Historique de chaque crédit ou déduction de solde de congés. */
export const mouvementsSolde = pgTable("mouvements_solde", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  typeSolde: text("type_solde").notNull(), // CP | RTT
  jours: numeric("jours", { precision: 5, scale: 1 }).notNull(), // négatif = déduction
  motif: text("motif").notNull(),
  idDemande: integer("id_demande").references(() => demandesAbsence.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

const octets = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Documents du dossier salarié (GED). Le fichier est stocké en base, donc sauvegardé avec le reste. */
export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  categorie: text("categorie").notNull(), // Contrat | Avenant | Pièce d'identité | Diplôme | Attestation | Autre
  nomFichier: text("nom_fichier").notNull(),
  typeMime: text("type_mime").notNull(),
  tailleOctets: integer("taille_octets").notNull(),
  contenu: octets("contenu").notNull(),
  dateDocument: date("date_document"), // date portée par le document lui-même (signature, délivrance), distincte de la date d'ajout
  genere: boolean("genere").notNull().default(false), // true = produit par Octopus (attestation, etc.)
  idDeposant: integer("id_deposant").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Suivi des alertes : une alerte est calculée à la volée, seule sa prise en charge est enregistrée. */
export const alertesSuivi = pgTable("alertes_suivi", {
  id: serial("id").primaryKey(),
  cle: text("cle").notNull(), // type:idCollaborateur:échéance
  statut: text("statut").notNull(), // traitee | ignoree
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("alertes_suivi_cle").on(t.cle)]);

/** Période de paie (un mois). Une fois validée, elle est figée avec les paramètres utilisés. */
export const paiePeriodes = pgTable("paie_periodes", {
  id: serial("id").primaryKey(),
  annee: integer("annee").notNull(),
  mois: integer("mois").notNull(),
  statut: text("statut").notNull().default("en_cours"), // en_cours | validee
  parametres: jsonb("parametres"), // copie des paramètres au moment de la validation
  moteur: text("moteur").notNull().default("simplifie"), // simplifie | complet (lot 24)
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  valideeLe: timestamp("validee_le", { withTimezone: true }),
}, (t) => [uniqueIndex("paie_periodes_mois").on(t.annee, t.mois)]);

/** Variables saisies pour un collaborateur et une période. */
export const paieVariables = pgTable("paie_variables", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  hsNombre: numeric("hs_nombre", { precision: 6, scale: 2 }).notNull().default("0"),
  hsMajoration: numeric("hs_majoration", { precision: 5, scale: 2 }).notNull().default("25"),
  primeMontant: numeric("prime_montant", { precision: 10, scale: 2 }).notNull().default("0"),
  primeLibelle: text("prime_libelle"),
  absNonRemJours: numeric("abs_non_rem_jours", { precision: 5, scale: 1 }).notNull().default("0"),
}, (t) => [uniqueIndex("paie_variables_cle").on(t.idPeriode, t.idCollaborateur)]);

/** Bulletin calculé à la validation. Les lignes sont figées : un changement ultérieur de paramètre ne le modifie pas. */
export const paieBulletins = pgTable("paie_bulletins", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  codeService: text("code_service").notNull(),
  classification: text("classification").notNull(),
  lignes: jsonb("lignes").notNull(),
  brutTotal: numeric("brut_total", { precision: 10, scale: 2 }).notNull(),
  cotisationsSalariales: numeric("cotisations_salariales", { precision: 10, scale: 2 }).notNull(),
  mutuelle: numeric("mutuelle", { precision: 10, scale: 2 }).notNull(),
  netAPayer: numeric("net_a_payer", { precision: 10, scale: 2 }).notNull(),
  cotisationsPatronales: numeric("cotisations_patronales", { precision: 10, scale: 2 }).notNull(),
  coutEmployeur: numeric("cout_employeur", { precision: 10, scale: 2 }).notNull(),
  idDocument: integer("id_document").references(() => documents.id),
  moteur: text("moteur").notNull().default("simplifie"),
  detail: jsonb("detail"), // bulletin complet (moteur réglementaire) : rémunération, cotisations, net, cumuls
}, (t) => [uniqueIndex("paie_bulletins_cle").on(t.idPeriode, t.idCollaborateur)]);

/** Dossier de paie d'un salarié (lot 24) : données administratives nécessaires au bulletin et au virement. Réservé aux RH. */
export const paieDossiers = pgTable("paie_dossiers", {
  idCollaborateur: integer("id_collaborateur").primaryKey().references(() => collaborateurs.idCollaborateur),
  numeroSecu: text("numero_secu"),
  iban: text("iban"),
  bic: text("bic"),
  modePaiement: text("mode_paiement").notNull().default("virement"), // virement | cheque
  pasMode: text("pas_mode").notNull().default("neutre"), // personnalise | neutre | individualise | aucun
  pasTaux: numeric("pas_taux", { precision: 5, scale: 2 }).notNull().default("0"),
  mutuelle: text("mutuelle").notNull().default("affilie"), // affilie | dispense
  motifDispense: text("motif_dispense"),
  prevoyance: boolean("prevoyance").notNull().default(true),
  abonnementTransport: numeric("abonnement_transport", { precision: 8, scale: 2 }).notNull().default("0"),
  titresRestaurant: boolean("titres_restaurant").notNull().default(true),
  situationFamiliale: text("situation_familiale"),
  categorie: text("categorie"), // forcer la catégorie (cadre, non_cadre, apprenti, stagiaire) ; vide = déduite du contrat et de la classification
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Éléments de rémunération récurrents d'un salarié (primes fixes, avantages, retenues mensuelles). */
export const paieElements = pgTable("paie_elements", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  libelle: text("libelle").notNull(),
  nature: text("nature").notNull(), // gain_soumis | gain_non_soumis | retenue_brute | retenue_nette | avantage_nature
  mode: text("mode").notNull().default("montant"), // montant | pourcentage_base
  valeur: numeric("valeur", { precision: 10, scale: 2 }).notNull(),
  dateDebut: date("date_debut").notNull(),
  dateFin: date("date_fin"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Retenues sur le net (lot 26) : acomptes, avances, saisies sur salaire, oppositions, pensions alimentaires. Prélevées mois après mois jusqu'à épuisement. */
export const paieRetenues = pgTable("paie_retenues", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  type: text("type").notNull(), // acompte | avance | saisie | opposition | pension
  libelle: text("libelle").notNull(),
  creancier: text("creancier"),
  reference: text("reference"),
  montantTotal: numeric("montant_total", { precision: 10, scale: 2 }).notNull(),
  mensualite: numeric("mensualite", { precision: 10, scale: 2 }), // null = prélevé en une fois dès que possible
  reste: numeric("reste", { precision: 10, scale: 2 }).notNull(),
  dateDebut: date("date_debut").notNull(),
  statut: text("statut").notNull().default("actif"), // actif | soldee | annulee
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Prélèvements effectivement opérés sur les bulletins validés (traçabilité du solde des retenues). */
export const paieRetenuesPrelevements = pgTable("paie_retenues_prelevements", {
  id: serial("id").primaryKey(),
  idRetenue: integer("id_retenue").notNull().references(() => paieRetenues.id),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  montant: numeric("montant", { precision: 10, scale: 2 }).notNull(),
}, (t) => [uniqueIndex("paie_retenues_prel_cle").on(t.idRetenue, t.idPeriode)]);

/** Variables du mois (moteur réglementaire) : heures, absences, lignes ponctuelles. */
export const paieVariablesReg = pgTable("paie_variables_reg", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  hs25: numeric("hs_25", { precision: 6, scale: 2 }).notNull().default("0"),
  hs50: numeric("hs_50", { precision: 6, scale: 2 }).notNull().default("0"),
  hc10: numeric("hc_10", { precision: 6, scale: 2 }).notNull().default("0"),
  hc25: numeric("hc_25", { precision: 6, scale: 2 }).notNull().default("0"),
  absNonRemJours: numeric("abs_non_rem_jours", { precision: 5, scale: 1 }).notNull().default("0"),
  maladieJoursOuvres: numeric("maladie_jours_ouvres", { precision: 5, scale: 1 }).notNull().default("0"),
  maladieJoursIndemnises: numeric("maladie_jours_indemnises", { precision: 5, scale: 1 }).notNull().default("0"),
  maladieCarence: numeric("maladie_carence", { precision: 5, scale: 1 }).notNull().default("0"),
  maladieMaintienPct: numeric("maladie_maintien_pct", { precision: 5, scale: 2 }),
  lignes: jsonb("lignes").notNull().default([]), // [{ nature, libelle, montant }]
  verifie: boolean("verifie").notNull().default(false),
  commentaire: text("commentaire"),
}, (t) => [uniqueIndex("paie_variables_reg_cle").on(t.idPeriode, t.idCollaborateur)]);

/** Visites médicales (suivi des dates uniquement, jamais le contenu médical). */
export const visitesMedicales = pgTable("visites_medicales", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  dateVisite: date("date_visite").notNull(),
  type: text("type").notNull(), // embauche | périodique | reprise
  idSaisisseur: integer("id_saisisseur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Notifications dans l'application (lot 7) : une ligne par destinataire. */
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  idUtilisateur: integer("id_utilisateur").notNull().references(() => utilisateurs.id),
  titre: text("titre").notNull(),
  message: text("message"),
  lien: text("lien"),
  lue: boolean("lue").notNull().default(false),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------------- Lot 8 : Formation ---------------- */

/** Catalogue : une ligne par formation (interne ou externe). */
export const formations = pgTable("formations", {
  id: serial("id").primaryKey(),
  intitule: text("intitule").notNull(),
  objectifs: text("objectifs"),
  dureeHeures: numeric("duree_heures", { precision: 6, scale: 1 }).notNull(),
  coutUnitaire: numeric("cout_unitaire", { precision: 10, scale: 2 }).notNull().default("0"),
  organisme: text("organisme").notNull(),
  typeFormation: text("type_formation").notNull(), // présentiel | distanciel | mixte
  domaine: text("domaine").notNull(),
  statut: text("statut").notNull().default("Planifiée"), // Planifiée | En cours | Terminée | Annulée
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Sessions d'une formation : une date et un nombre de places limité. */
export const formationSessions = pgTable("formation_sessions", {
  id: serial("id").primaryKey(),
  idFormation: integer("id_formation").notNull().references(() => formations.id),
  dateDebut: date("date_debut").notNull(),
  dateFin: date("date_fin").notNull(),
  lieu: text("lieu"),
  places: integer("places").notNull(),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Inscription : en_attente_manager → validee_manager → confirmee (RH) ; ou refusee / annulee (avec motif). */
export const formationInscriptions = pgTable("formation_inscriptions", {
  id: serial("id").primaryKey(),
  idSession: integer("id_session").notNull().references(() => formationSessions.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  statut: text("statut").notNull().default("en_attente_manager"),
  idDemandeur: integer("id_demandeur").references(() => utilisateurs.id),
  motif: text("motif"), // motif de refus ou d'annulation
  idDecideur: integer("id_decideur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Habilitations obligatoires (SST, CACES, habilitation électrique, RGPD…) et population concernée. */
export const habilitations = pgTable("habilitations", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  dureeValiditeMois: integer("duree_validite_mois").notNull(),
  services: text("services"), // codes de service séparés par des virgules ; vide = pas de critère de service
  postes: text("postes"),     // mots-clés d'intitulé de poste séparés par des virgules ; vide = pas de critère de poste
  actif: boolean("actif").notNull().default(true),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Obtention (ou renouvellement) : l'expiration est calculée à l'enregistrement. La plus récente fait foi. */
export const habilitationObtentions = pgTable("habilitation_obtentions", {
  id: serial("id").primaryKey(),
  idHabilitation: integer("id_habilitation").notNull().references(() => habilitations.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  dateObtention: date("date_obtention").notNull(),
  dateExpiration: date("date_expiration").notNull(),
  idSaisisseur: integer("id_saisisseur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/* ============================== Recrutement (lot 9) ============================== */

/** Offre d'emploi : Brouillon → Publiée → Pourvue (automatique quand tous les postes sont pourvus) ou Annulée. */
export const offres = pgTable("recrutement_offres", {
  id: serial("id").primaryKey(),
  intitule: text("intitule").notNull(),
  codeService: text("code_service").notNull(),
  idManager: integer("id_manager").references(() => collaborateurs.idCollaborateur), // manager responsable du recrutement
  typeContrat: text("type_contrat").notNull(),
  nbPostes: integer("nb_postes").notNull().default(1),
  description: text("description"),
  competences: text("competences"), // séparées par |
  statut: text("statut").notNull().default("Brouillon"),
  idCreateur: integer("id_createur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  publieeLe: date("publiee_le"),
  clotureeLe: date("cloturee_le"),
  idPoste: integer("id_poste"), // lot 77 : position à pourvoir (module Entrée) que l'offre doit pourvoir
  // Lot 80 : éléments repris de la position (modifiables)
  localisation: text("localisation"),
  salaireMin: numeric("salaire_min", { precision: 10, scale: 2 }), // annuel brut
  salaireMax: numeric("salaire_max", { precision: 10, scale: 2 }), // annuel brut
});

/** Candidat : étapes nouveau → preselectionne → entretien_planifie → offre_envoyee → integre ; ou refuse (motif). */
export const candidats = pgTable("recrutement_candidats", {
  id: serial("id").primaryKey(),
  idOffre: integer("id_offre").notNull().references(() => offres.id),
  prenom: text("prenom").notNull(),
  nom: text("nom").notNull(),
  email: text("email"),
  telephone: text("telephone"),
  source: text("source").notNull().default("Autre"),
  cvUrl: text("cv_url"),
  competences: text("competences"), // séparées par |
  etape: text("etape").notNull().default("nouveau"),
  motifRefus: text("motif_refus"),
  dateIntegration: date("date_integration"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Notes d'évaluation horodatées (visibles des RH et du manager responsable de l'offre). */
export const candidatNotes = pgTable("recrutement_notes", {
  id: serial("id").primaryKey(),
  idCandidat: integer("id_candidat").notNull().references(() => candidats.id),
  idAuteur: integer("id_auteur").references(() => utilisateurs.id),
  texte: text("texte").notNull(),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Historique des changements d'étape. */
export const candidatHistorique = pgTable("recrutement_historique", {
  id: serial("id").primaryKey(),
  idCandidat: integer("id_candidat").notNull().references(() => candidats.id),
  etapeDe: text("etape_de"),
  etapeVers: text("etape_vers").notNull(),
  motif: text("motif"),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Entretien de recrutement planifié. */
export const entretiensRecrutement = pgTable("recrutement_entretiens", {
  id: serial("id").primaryKey(),
  idCandidat: integer("id_candidat").notNull().references(() => candidats.id),
  idInterviewer: integer("id_interviewer").references(() => collaborateurs.idCollaborateur),
  dateEntretien: date("date_entretien").notNull(),
  heure: text("heure").notNull(), // HH:MM
  lieu: text("lieu"),
  statut: text("statut").notNull().default("planifie"), // planifie | realise | annule
  idPlanificateur: integer("id_planificateur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Checklist d'accueil créée quand un candidat est intégré. */
export const onboardingTaches = pgTable("recrutement_onboarding", {
  id: serial("id").primaryKey(),
  idCandidat: integer("id_candidat").notNull().references(() => candidats.id),
  libelle: text("libelle").notNull(),
  responsable: text("responsable").notNull(), // RH | Manager | IT | Collaborateur
  echeance: date("echeance"),
  fait: boolean("fait").notNull().default(false),
  faitLe: date("fait_le"),
});

/* ============================== Entretiens & performance (lot 10) ============================== */

/** Campagne d'entretiens : Brouillon → Ouverte (génère les entretiens) → Clôturée. */
export const campagnes = pgTable("perf_campagnes", {
  id: serial("id").primaryKey(),
  intitule: text("intitule").notNull(),
  typeEntretien: text("type_entretien").notNull(), // annuel | professionnel | mi_annee
  annee: integer("annee").notNull(),
  dateDebut: date("date_debut").notNull(),
  dateFin: date("date_fin").notNull(),
  services: text("services"), // codes de service séparés par des virgules ; vide = toute l'entreprise
  statut: text("statut").notNull().default("Brouillon"),
  idCreateur: integer("id_createur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Entretien individuel : brouillon → en_cours → soumis (manager) → signe (collaborateur). */
export const entretiensPerf = pgTable("perf_entretiens", {
  id: serial("id").primaryKey(),
  idCampagne: integer("id_campagne").notNull().references(() => campagnes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  idManager: integer("id_manager").notNull().references(() => collaborateurs.idCollaborateur),
  statut: text("statut").notNull().default("brouillon"),
  dateEntretien: date("date_entretien"),
  bilanPeriode: text("bilan_periode"),
  evaluationCompetences: text("evaluation_competences"),
  souhaitsEvolution: text("souhaits_evolution"),
  besoinsFormation: text("besoins_formation"),
  syntheseManager: text("synthese_manager"),
  noteGlobale: integer("note_globale"), // 1 à 4, saisie par le manager
  commentaireCollaborateur: text("commentaire_collaborateur"),
  soumisLe: timestamp("soumis_le", { withTimezone: true }),
  signeLe: timestamp("signe_le", { withTimezone: true }),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Objectifs individuels, suivis dans le temps (éventuellement fixés lors d'un entretien). */
export const objectifs = pgTable("perf_objectifs", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  idEntretien: integer("id_entretien").references(() => entretiensPerf.id),
  intitule: text("intitule").notNull(),
  description: text("description"),
  echeance: date("echeance").notNull(),
  avancement: integer("avancement").notNull().default(0), // 0 à 100
  statut: text("statut").notNull().default("en_cours"), // en_cours | atteint | non_atteint | abandonne
  idCreateur: integer("id_createur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Niveau de potentiel (1 à 3) attribué par les RH : second axe de la matrice 9-box. */
export const potentiels = pgTable("perf_potentiels", {
  idCollaborateur: integer("id_collaborateur").primaryKey().references(() => collaborateurs.idCollaborateur),
  niveau: integer("niveau").notNull(),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
});

/* ============================== Centre de documents RH (lot 14) ============================== */

/** Modèle de courrier avec variables {{prenom}}, {{poste}}… ; les modèles « système » sont fournis par défaut et ne peuvent pas être supprimés. */
export const modelesCourrier = pgTable("modeles_courrier", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  libelle: text("libelle").notNull(),
  objet: text("objet").notNull(),
  corps: text("corps").notNull(),
  systeme: boolean("systeme").notNull().default(false),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});

/* ============================== Démarches RH en libre-service (lot 17) ============================== */

/** Demande administrative d'un collaborateur : attestation (générée par les RH en un clic) ou demande libre avec réponse. */
export const demandesAdmin = pgTable("demandes_admin", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  type: text("type").notNull(), // attestation_travail | attestation_salaire | autre
  commentaire: text("commentaire"),
  statut: text("statut").notNull().default("soumise"), // soumise | traitee | refusee | annulee
  reponse: text("reponse"), // réponse ou motif de refus
  idDocument: integer("id_document").references(() => documents.id),
  idTraitant: integer("id_traitant").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  traiteLe: timestamp("traite_le", { withTimezone: true }),
});

/* ============================== Offboarding (lot 18) ============================== */

/** Checklist de départ créée quand une sortie est déclarée. */
export const offboardingTaches = pgTable("offboarding_taches", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  libelle: text("libelle").notNull(),
  responsable: text("responsable").notNull(), // RH | Manager | IT | Collaborateur
  categorie: text("categorie"), // lot 70 : Légal | Administratif | Paie | Matériel | Accès | Humain
  echeance: date("echeance"),
  fait: boolean("fait").notNull().default(false),
  faitLe: date("fait_le"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Cycles horaires (lot 29) : semaines types qui se répètent. `semaines` = tableau de semaines, chacune de 7 jours (plage ou null). */
export const cyclesHoraires = pgTable("cycles_horaires", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  libelle: text("libelle").notNull(),
  description: text("description").notNull().default(""),
  semaines: jsonb("semaines").notNull(),
  actif: boolean("actif").notNull().default(true),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Affectation d'un collaborateur à un cycle, avec date d'effet. Une seule affectation ouverte (dateFin vide) par personne. */
export const cyclesAffectations = pgTable("cycles_affectations", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  idCycle: integer("id_cycle").notNull().references(() => cyclesHoraires.id),
  dateDebut: date("date_debut").notNull(),
  dateFin: date("date_fin"),
  motif: text("motif").notNull().default(""),
  origine: text("origine").notNull().default("manuel"), // initial | manuel | robot
  reference: text("reference"), // numéro du ticket à l'origine du changement (garantit qu'un ticket n'est appliqué qu'une fois)
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("cycles_aff_reference").on(t.reference, t.idCollaborateur)]);

/** Clés d'accès des applications tierces (outil de tickets, robot). Seule l'empreinte de la clé est conservée. */
export const clesApi = pgTable("cles_api", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  prefixe: text("prefixe").notNull(),
  empreinte: text("empreinte").notNull().unique(),
  portees: jsonb("portees").notNull(), // ["lecture", "authentification", "cycles"]
  actif: boolean("actif").notNull().default(true),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  dernierUsageLe: timestamp("dernier_usage_le", { withTimezone: true }),
});

/** Journal des appels du robot : chaque demande reçue, simulée, appliquée ou refusée. */
export const robotExecutions = pgTable("robot_executions", {
  id: serial("id").primaryKey(),
  cle: text("cle").notNull(), // nom de la clé utilisée
  action: text("action").notNull(),
  reference: text("reference"),
  statut: text("statut").notNull(), // applique | simulation | refuse | deja_traite
  detail: jsonb("detail"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Congés acquis à chaque paie validée (lot 32). Valeurs exactes ; le solde du collaborateur est crédité sans dérive d'arrondi. */
export const congesAcquisitions = pgTable("conges_acquisitions", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  cp: numeric("cp", { precision: 6, scale: 2 }).notNull(),
  rtt: numeric("rtt", { precision: 6, scale: 2 }).notNull(),
  cpCredite: numeric("cp_credite", { precision: 6, scale: 1 }).notNull(),
  rttCredite: numeric("rtt_credite", { precision: 6, scale: 1 }).notNull(),
}, (t) => [uniqueIndex("conges_acq_cle").on(t.idCollaborateur, t.idPeriode)]);

/** Bulletins rectificatifs (lot 32) : trace de chaque « annule et remplace » avec l'ancien bulletin et les écarts. */
/* ───────────── Lot 81 : chaîne de paie (source unique, étapes, obsolescence, historique) ───────────── */

/** Historique des variables : chaque modification garde l'ancienne valeur (avant) et la nouvelle (après). */
export const paieVariablesHistorique = pgTable("paie_variables_historique", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  avant: jsonb("avant"), // null = première saisie
  apres: jsonb("apres").notNull(),
  source: text("source").notNull().default("saisie"), // saisie | import | gta | solde
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  le: timestamp("le", { withTimezone: true }).notNull().defaultNow(),
});

/** Résultats de paie produits par le moteur au « Lancement du calcul » : source unique des contrôles, de la DSN, de la comptabilisation et du DataLab. */
export const paieResultats = pgTable("paie_resultats", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  resultat: jsonb("resultat").notNull(),
  variables: jsonb("variables").notNull(), // variables utilisées pour ce calcul
  empreinte: text("empreinte").notNull(), // empreinte du résultat (détection « modifié après calcul »)
  calculeLe: timestamp("calcule_le", { withTimezone: true }).notNull().defaultNow(),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
}, (t) => [uniqueIndex("paie_resultats_cle").on(t.idPeriode, t.idCollaborateur)]);

/** Étapes du cycle (variables, contrôles, DSN, comptabilisation) : une ligne par production, l'historique est conservé. */
export const paieCycleEtapes = pgTable("paie_cycle_etapes", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  etape: text("etape").notNull(), // variables | controles | dsn | compta
  version: integer("version").notNull().default(1),
  statut: text("statut").notNull().default("produite"), // produite | transmise | remplacee
  nature: text("nature").notNull().default("normale"), // normale | annule_remplace | contre_passation
  empreinte: text("empreinte").notNull(), // empreinte des données d'entrée (variables ou résultats de calcul)
  totaux: jsonb("totaux"),
  contenu: jsonb("contenu"),
  remplace: integer("remplace"),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  transmiseLe: timestamp("transmise_le", { withTimezone: true }),
});

export const paieRectifications = pgTable("paie_rectifications", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  numero: integer("numero").notNull(),
  motif: text("motif").notNull(),
  ancienDetail: jsonb("ancien_detail").notNull(),
  idDocumentAncien: integer("id_document_ancien"),
  ecartBrut: numeric("ecart_brut", { precision: 10, scale: 2 }).notNull(),
  ecartNet: numeric("ecart_net", { precision: 10, scale: 2 }).notNull(),
  ecartCout: numeric("ecart_cout", { precision: 10, scale: 2 }).notNull(),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Référentiel des règles de paie sourcées (lot 34). Chaque règle est datée, rattachée à une source et soumise à validation.
 * Une modification d'une règle validée crée une nouvelle version (l'ancienne est conservée, chaînée par id_precedente).
 */
export const paieRegles = pgTable("paie_regles", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),                 // ex. MIN_CONV (minimum conventionnel mensuel)
  nom: text("nom").notNull(),
  description: text("description").notNull().default(""),
  categorie: text("categorie").notNull(),       // minimum_salaire | prime | majoration | absence | indemnite | autre
  origine: text("origine").notNull(),           // legal | idcc | accord | employeur | individuel
  reference: text("reference").notNull().default(""),
  url: text("url").notNull().default(""),
  datePublication: date("date_publication"),
  dateEffet: date("date_effet").notNull(),
  dateFin: date("date_fin"),
  population: text("population").notNull().default("*"), // classification visée (ex. « Employé N1 ») ou * pour tous
  valeur: numeric("valeur", { precision: 12, scale: 4 }),
  unite: text("unite").notNull().default("EUR/mois"),
  conditions: text("conditions").notNull().default(""),
  priorite: integer("priorite").notNull().default(0),
  statut: text("statut").notNull().default("brouillon"), // brouillon | a_valider | valide | suspendu | expire
  fictive: boolean("fictive").notNull().default(false),
  idAuteur: integer("id_auteur").references(() => utilisateurs.id),
  idValideur: integer("id_valideur").references(() => utilisateurs.id),
  valideLe: timestamp("valide_le", { withTimezone: true }),
  commentaireValidation: text("commentaire_validation"),
  version: integer("version").notNull().default(1),
  idPrecedente: integer("id_precedente"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Centre d'anomalies de paie (lot 35) : chaque anomalie détectée est suivie jusqu'à sa résolution, avec preuve. */
export const paieAnomalies = pgTable("paie_anomalies", {
  id: serial("id").primaryKey(),
  idPeriode: integer("id_periode").notNull().references(() => paiePeriodes.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  controle: text("controle").notNull(),          // code du contrôle
  libelle: text("libelle").notNull(),
  priorite: text("priorite").notNull(),          // bloquant | alerte
  valeurDetectee: text("valeur_detectee").notNull().default(""),
  valeurAttendue: text("valeur_attendue").notNull().default(""),
  statut: text("statut").notNull().default("ouverte"), // ouverte | en_cours | justifiee | corrigee | disparue
  idProprietaire: integer("id_proprietaire").references(() => utilisateurs.id),
  commentaire: text("commentaire"),
  decision: text("decision"),
  justificatif: text("justificatif"),
  idResolveur: integer("id_resolveur").references(() => utilisateurs.id),
  resoluLe: timestamp("resolu_le", { withTimezone: true }),
  detecteeLe: timestamp("detectee_le", { withTimezone: true }).notNull().defaultNow(),
  vueLe: timestamp("vue_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("paie_anomalies_cle").on(t.idPeriode, t.idCollaborateur, t.controle)]);

/** DataLab Paie (lot 36) : requêtes enregistrées (définition déclarative, jamais de SQL) et journal des exécutions et extractions. */
export const datalabRequetes = pgTable("datalab_requetes", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  description: text("description").notNull().default(""),
  idProprietaire: integer("id_proprietaire").references(() => utilisateurs.id),
  definition: jsonb("definition").notNull(),
  partagee: boolean("partagee").notNull().default(false),
  version: integer("version").notNull().default(1),
  derniereExecution: timestamp("derniere_execution", { withTimezone: true }),
  dureeMs: integer("duree_ms"),
  nbLignes: integer("nb_lignes"),
  resultatControle: text("resultat_controle"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});
export const datalabExecutions = pgTable("datalab_executions", {
  id: serial("id").primaryKey(),
  idRequete: integer("id_requete"),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  definition: jsonb("definition").notNull(),
  nbLignes: integer("nb_lignes").notNull(),
  dureeMs: integer("duree_ms").notNull(),
  export: boolean("export").notNull().default(false),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

// ═══════════════ GTA Distribution (lots 37 à 41) ═══════════════
/**
 * Badgeages (mouvements). Un mouvement n'est jamais modifié ni effacé : une correction crée une nouvelle version
 * (id_precedent) et l'ancienne passe au statut « remplace » ; une suppression passe au statut « supprime ».
 */
export const gtaBadgeages = pgTable("gta_badgeages", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  date: date("date").notNull(),                 // journée de rattachement
  heure: text("heure").notNull(),               // HH:MM ; une heure < heure d'entrée est lue le lendemain (travail de nuit)
  sens: text("sens").notNull(),                 // E (entrée) | S (sortie)
  terminal: text("terminal").notNull().default(""),
  origine: text("origine").notNull(),           // badgeuse | mobile | manuel | import | api | saisie_masse
  statut: text("statut").notNull().default("actif"), // actif | remplace | supprime
  idPrecedent: integer("id_precedent"),
  motif: text("motif"),
  idAuteur: integer("id_auteur").references(() => utilisateurs.id),
  idTraitement: text("id_traitement"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("gta_badgeages_collab_date").on(t.idCollaborateur, t.date)]);

/** Planning prévu ponctuel (remplace l'horaire du cycle pour une journée) : horaire, repos, activité, rayon. */
export const gtaPlanning = pgTable("gta_planning", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  date: date("date").notNull(),
  debut: text("debut"), fin: text("fin"),        // null = repos
  pause: integer("pause").notNull().default(0),
  activite: text("activite").notNull().default(""),
  rayon: text("rayon").notNull().default(""),
  statut: text("statut").notNull().default("actif"), // actif | remplace | annule
  idPrecedent: integer("id_precedent"),
  motif: text("motif"),
  idAuteur: integer("id_auteur").references(() => utilisateurs.id),
  idTraitement: text("id_traitement"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("gta_planning_collab_date").on(t.idCollaborateur, t.date)]);

/** Variables GTA saisies (temps, primes, activités…) : jamais écrasées, annulées par statut. */
export const gtaVariables = pgTable("gta_variables", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  date: date("date").notNull(),
  code: text("code").notNull(),
  quantite: numeric("quantite", { precision: 10, scale: 2 }).notNull(),
  heureDebut: text("heure_debut"), heureFin: text("heure_fin"),
  commentaire: text("commentaire").notNull().default(""),
  justificatif: text("justificatif").notNull().default(""),
  origine: text("origine").notNull().default("manuel"),
  statut: text("statut").notNull().default("saisi"), // saisi | valide | rejete | annule
  idAuteur: integer("id_auteur").references(() => utilisateurs.id),
  idValideur: integer("id_valideur").references(() => utilisateurs.id),
  valideLe: timestamp("valide_le", { withTimezone: true }),
  idTraitement: text("id_traitement"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("gta_variables_collab_date").on(t.idCollaborateur, t.date)]);

/** Journée GTA : statut de validation, consigne et résultat figé au moment de la validation. */
export const gtaJournees = pgTable("gta_journees", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  date: date("date").notNull(),
  statut: text("statut").notNull().default("a_valider"), // a_valider | valide_manager | valide_gta | rejete
  consigne: text("consigne").notNull().default(""),
  commentaire: text("commentaire").notNull().default(""),
  resultat: jsonb("resultat"),
  idValideur: integer("id_valideur").references(() => utilisateurs.id),
  valideLe: timestamp("valide_le", { withTimezone: true }),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("gta_journees_cle").on(t.idCollaborateur, t.date)]);

/** Traitements de saisie en masse : un identifiant unique, annulable en bloc. */
export const gtaTraitements = pgTable("gta_traitements", {
  id: text("id").primaryKey(),
  mode: text("mode").notNull(),               // horaires | badgeages | absences | variables
  description: text("description").notNull(),
  perimetre: jsonb("perimetre").notNull(),
  nbLignes: integer("nb_lignes").notNull(),
  statut: text("statut").notNull().default("applique"), // applique | annule
  idAuteur: integer("id_auteur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  idAnnuleur: integer("id_annuleur").references(() => utilisateurs.id),
  annuleLe: timestamp("annule_le", { withTimezone: true }),
});

/** Périodes GTA (mois) : calcul, validation, clôture, réouverture motivée, export manuel vers la paie. */
export const gtaPeriodes = pgTable("gta_periodes", {
  id: serial("id").primaryKey(),
  annee: integer("annee").notNull(), mois: integer("mois").notNull(),
  statut: text("statut").notNull().default("ouverte"), // ouverte | cloturee
  resultat: jsonb("resultat"),                           // variables de paie figées à la clôture
  idCloturePar: integer("id_cloture_par").references(() => utilisateurs.id),
  clotureLe: timestamp("cloture_le", { withTimezone: true }),
  motifReouverture: text("motif_reouverture"),
  idPeriodePaie: integer("id_periode_paie"),             // dernier import manuel dans la paie
  exporteLe: timestamp("exporte_le", { withTimezone: true }),
  idExportePar: integer("id_exporte_par").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("gta_periodes_mois").on(t.annee, t.mois)]);

/** Préférences personnelles (lots 43 à 45) : langue, photo, modules favoris, catégories repliées, volet droit, abonnements aux alertes. */
export const preferencesUtilisateurs = pgTable("preferences_utilisateurs", {
  idUtilisateur: integer("id_utilisateur").primaryKey().references(() => utilisateurs.id),
  langue: text("langue").notNull().default("fr"),
  photo: text("photo"), // image redimensionnée, en data URL (300 Ko au plus)
  favoris: jsonb("favoris").notNull().default([]),
  groupesReplies: jsonb("groupes_replies").notNull().default([]),
  voletDroit: boolean("volet_droit").notNull().default(true),
  abonnements: jsonb("abonnements").notNull().default(["actualites", "formations", "postes", "seminaires", "securite"]),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Informations personnelles (lots 43 et 48) : mises à jour par les déclarations validées par la RH (adresse, nom d'usage, enfants…). */
export const infosPersonnelles = pgTable("infos_personnelles", {
  idCollaborateur: integer("id_collaborateur").primaryKey().references(() => collaborateurs.idCollaborateur),
  nomUsage: text("nom_usage"),
  adresse: text("adresse"), codePostal: text("code_postal"), ville: text("ville"),
  telephone: text("telephone"), emailPerso: text("email_perso"),
  situationFamiliale: text("situation_familiale"), enfants: integer("enfants").notNull().default(0),
  contactUrgence: text("contact_urgence"),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Actualités internes (lot 45) : publiées par la RH, classées par thème d'abonnement. */
export const actualites = pgTable("actualites", {
  id: serial("id").primaryKey(),
  theme: text("theme").notNull(),           // actualites | seminaires | securite (formations et postes sont lus dans leurs modules)
  titre: text("titre").notNull(),
  resume: text("resume").notNull(),
  contenu: text("contenu").notNull().default(""),
  dateEvenement: date("date_evenement"),
  publieLe: date("publie_le").notNull(),
  idAuteur: integer("id_auteur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Signalements RPS (lot 46) : harcèlement (victime ou témoin) ou détresse d'un salarié signalée par son manager. Lisibles par la RH seule. */
export const rpsSignalements = pgTable("rps_signalements", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(),                 // harcelement_moral | harcelement_sexuel | detresse | autre
  qualite: text("qualite").notNull(),           // victime | temoin | manager
  idAuteur: integer("id_auteur").notNull().references(() => utilisateurs.id),
  idConcerne: integer("id_concerne").references(() => collaborateurs.idCollaborateur), // salarié en détresse (signalement manager)
  description: text("description").notNull(),
  personnesMisesEnCause: text("personnes_mises_en_cause"),
  souhaiteEtreRappele: boolean("souhaite_etre_rappele").notNull().default(true),
  statut: text("statut").notNull().default("recu"), // recu | pris_en_charge | clos
  suivi: jsonb("suivi").$type<{ le: string; par: number; statut: string; note: string }[]>().notNull().default([]),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Déclarations de changement de situation (lot 48) : appliquées au dossier seulement après validation RH ; l'ancienne valeur est conservée. */
export const declarations = pgTable("declarations", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  type: text("type").notNull(),                 // nom | rib | adresse | naissance | situation | coordonnees
  donnees: jsonb("donnees").$type<Record<string, string>>().notNull(),
  ancien: jsonb("ancien").$type<Record<string, string | number | null>>(),
  justificatif: octets("justificatif"),
  justificatifNom: text("justificatif_nom"),
  justificatifMime: text("justificatif_mime"),
  statut: text("statut").notNull().default("soumise"), // soumise | appliquee | refusee | annulee
  motif: text("motif"),
  idDocument: integer("id_document").references(() => documents.id),
  idTraitant: integer("id_traitant").references(() => utilisateurs.id),
  traiteLe: timestamp("traite_le", { withTimezone: true }),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Choix de mode de déplacement domicile-travail (lot 50) : déclaré par le salarié, validé par le N+1, puis appliqué à la paie. Versionné (jamais écrasé). */
export const mobiliteChoix = pgTable("mobilite_choix", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  mode: text("mode").notNull(),                 // transports_commun | train | voiture | velo | velo_electrique | marche
  parametres: jsonb("parametres").$type<Record<string, string | number>>().notNull(),
  distanceKm: numeric("distance_km", { precision: 6, scale: 1 }).notNull(),
  sourceDistance: text("source_distance").notNull(), // itineraire | estimation | saisie
  montantMensuel: numeric("montant_mensuel", { precision: 8, scale: 2 }).notNull(),
  detail: jsonb("detail").$type<{ libelle: string; montant: number; nature: string }[]>().notNull(),
  statut: text("statut").notNull().default("soumis"), // soumis | valide | refuse | annule | remplace
  dateEffet: date("date_effet"),
  motif: text("motif"),
  idValideur: integer("id_valideur").references(() => utilisateurs.id),
  valideLe: timestamp("valide_le", { withTimezone: true }),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/* ═══════════════ Lot 51 : module Entrée (postes, contrats, création du profil) ═══════════════ */

/** Référentiel des postes : code unique, rattachement (service, BU, établissement), CSP et manager du poste. */
/** Lot 65 : codes emploi (référentiel des emplois ; plusieurs positions, donc plusieurs salariés, par emploi). */
export const emplois = pgTable("emplois", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  intitule: text("intitule").notNull(),
  codeService: text("code_service").notNull(),
  bu: text("bu").notNull(),
  csp: text("csp").notNull(),
  niveauClassification: text("niveau_classification").notNull(),
  typeContrat: text("type_contrat").notNull().default("CDI"),
  dateFinPrevue: date("date_fin_prevue"), // uniquement hors CDI
  codeGrille: integer("code_grille").notNull(), // grille interne de rémunération 1 à 10
  idEmploiManager: integer("id_emploi_manager"),
  fiche: jsonb("fiche").$type<{ mission: string; activites: string; competences: string; conditions: string }>(),
  idOrigine: integer("id_origine"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Positions (une par salarié ou siège à pourvoir) ; table historique « postes », code = code position unique. */
export const postes = pgTable("postes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  intitule: text("intitule").notNull(),
  codeService: text("code_service").notNull(),
  bu: text("bu").notNull(),
  etablissement: text("etablissement").notNull(),
  csp: text("csp").notNull(),
  niveauClassification: text("niveau_classification").notNull(),
  typeContrat: text("type_contrat").notNull().default("CDI"),
  salaireReference: numeric("salaire_reference", { precision: 10, scale: 2 }),
  idManagerPoste: integer("id_manager_poste").references(() => collaborateurs.idCollaborateur),
  statut: text("statut").notNull().default("ouvert"), // ouvert | pourvu | ferme
  idTitulaire: integer("id_titulaire").references(() => collaborateurs.idCollaborateur),
  idOrigine: integer("id_origine"), // poste dupliqué
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  fichePoste: text("fiche_poste"), // lot 63 : missions et activités (modifiable par la RH)
  idEmploi: integer("id_emploi").references(() => emplois.id), // lot 65
});

/** Contrat d'embauche et son circuit : validation RH → validation manager → signature RRH → signature électronique du salarié → profil créé. */
export const contratsEmbauche = pgTable("contrats_embauche", {
  id: serial("id").primaryKey(),
  idPoste: integer("id_poste").notNull().references(() => postes.id),
  idCandidat: integer("id_candidat").references(() => candidats.id),
  prenom: text("prenom").notNull(),
  nom: text("nom").notNull(),
  emailPerso: text("email_perso").notNull(),
  dateNaissance: date("date_naissance"), // lot 63 : peut être complétée par le futur salarié
  typeContrat: text("type_contrat").notNull(),
  dateDebut: date("date_debut").notNull(),
  dateFin: date("date_fin"),
  salaireBrut: numeric("salaire_brut", { precision: 10, scale: 2 }).notNull(),
  tauxTemps: numeric("taux_temps", { precision: 3, scale: 2 }).notNull().default("1.00"),
  statut: text("statut").notNull().default("creation"), // creation (lot 63) | attente_rh | attente_manager | attente_rrh | attente_salarie | signe | profil_cree | refuse | annule
  etapes: jsonb("etapes").$type<{ etape: string; decision: string; par: number | null; nom: string; le: string; motif?: string }[]>().notNull().default([]),
  jeton: text("jeton").unique(),
  jetonExpire: timestamp("jeton_expire", { withTimezone: true }),
  signatureSalarie: jsonb("signature_salarie").$type<{ nom: string; le: string; empreinte: string; image?: string }>(),
  idCollaborateurCree: integer("id_collaborateur_cree").references(() => collaborateurs.idCollaborateur),
  idDocument: integer("id_document").references(() => documents.id),
  idCreateur: integer("id_createur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  // Lot 63 : étape « Création du contrat », période d'essai, co-rédaction, commentaires surlignés, informations du futur salarié
  periodeEssai: text("periode_essai"),
  idRhEnCharge: integer("id_rh_en_charge").references(() => utilisateurs.id),
  redacteurs: jsonb("redacteurs").$type<number[]>().notNull().default([]),
  commentaires: jsonb("commentaires").$type<{ id: string; extrait: string; texte: string; par: number; nom: string; le: string; etape: string; resolu?: boolean }[]>().notNull().default([]),
  jetonInfos: text("jeton_infos").unique(),
  jetonInfosExpire: timestamp("jeton_infos_expire", { withTimezone: true }),
  infosSalarie: jsonb("infos_salarie").$type<Record<string, string>>(),
  infosSoumisesLe: timestamp("infos_soumises_le", { withTimezone: true }),
  courriels: jsonb("courriels").$type<{ a: string; objet: string; corps: string; le: string; par: string }[]>().notNull().default([]),
  // Lot 66 : texte du contrat rédigé à la main (préambule et articles modifiés ; les autres restent générés)
  texteModifie: jsonb("texte_modifie").$type<import("@/lib/entree").TexteModifie>(),
  // Lot 80 : checklist d'onboarding (préparation de l'arrivée), une fois le contrat finalisé
  onboarding: jsonb("onboarding").$type<{ cle: string; fait: boolean; le?: string; par?: string; note?: string }[]>().notNull().default([]),
});

/** Lot 80 : historique des affectations d'un salarié à une position (code position), avec le motif du changement. */
export const affectationsPositions = pgTable("affectations_positions", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  idPoste: integer("id_poste").notNull().references(() => postes.id),
  codePoste: text("code_poste").notNull(),
  idPosteAncien: integer("id_poste_ancien"),
  codeAncien: text("code_ancien"),
  motif: text("motif").notNull(),
  commentaire: text("commentaire"),
  dateEffet: date("date_effet").notNull(),
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/* ═══════════════ Lot 52 : coffre-fort numérique (service distinct du SIRH) ═══════════════ */

/** Compte du coffre-fort : identifiants PERSONNELS (e-mail personnel), indépendants du compte SIRH ; reste actif après le départ. */
export const coffreComptes = pgTable("coffre_comptes", {
  id: serial("id").primaryKey(),
  idCollaborateur: integer("id_collaborateur").notNull().unique().references(() => collaborateurs.idCollaborateur),
  email: text("email").notNull().unique(),
  motDePasseHash: text("mot_de_passe_hash"),
  jetonInvitation: text("jeton_invitation").unique(),
  jetonExpire: timestamp("jeton_expire", { withTimezone: true }),
  actif: boolean("actif").notNull().default(true),
  dernierAcces: timestamp("dernier_acces", { withTimezone: true }),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Documents déposés : COPIE du document (le coffre ne dépend plus du SIRH, ni de la suppression d'un document, ni du départ). */
export const coffreDocuments = pgTable("coffre_documents", {
  id: serial("id").primaryKey(),
  idCompte: integer("id_compte").notNull().references(() => coffreComptes.id),
  source: text("source").notNull(),          // cle de dédoublonnage : document:<id> | visites:<date>
  categorie: text("categorie").notNull(),    // bulletin | contrat | visite | attestation | autre
  titre: text("titre").notNull(),
  nomFichier: text("nom_fichier").notNull(),
  typeMime: text("type_mime").notNull(),
  contenu: octets("contenu").notNull(),
  dateDocument: date("date_document"),
  deposeLe: timestamp("depose_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("coffre_documents_source").on(t.idCompte, t.source)]);

/** Signatures électroniques (simulées) de documents de l'entreprise par les salariés (lot 56 : charte RGPD). Une ligne par version signée. */
export const signaturesDocuments = pgTable("signatures_documents", {
  id: serial("id").primaryKey(),
  document: text("document").notNull(),        // charte_rgpd
  version: text("version").notNull(),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  idUtilisateur: integer("id_utilisateur").notNull().references(() => utilisateurs.id),
  nomSaisi: text("nom_saisi").notNull(),
  empreinte: text("empreinte").notNull(),
  image: text("image"), // lot 71 : signature manuscrite (PNG en data URL)
  idDocument: integer("id_document").references(() => documents.id),
  signeLe: timestamp("signe_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("signatures_documents_unique").on(t.document, t.version, t.idCollaborateur)]);

/* ═══════════════ Lot 57 : gestionnaire de rendez-vous ═══════════════ */

/** Rendez-vous proposé par un manager (ou la RH) à un ou plusieurs collaborateurs, avec plusieurs créneaux au choix. */
export const rendezVous = pgTable("rendez_vous", {
  id: serial("id").primaryKey(),
  idOrganisateur: integer("id_organisateur").notNull().references(() => utilisateurs.id),
  idCollabOrganisateur: integer("id_collab_organisateur").references(() => collaborateurs.idCollaborateur),
  titre: text("titre").notNull(),
  type: text("type").notNull(),               // rh | projet | reunion | entretien | autre
  modalite: text("modalite").notNull(),       // sur_place | visio | telephone
  lieu: text("lieu"),
  lienVisio: text("lien_visio"),
  dureeMin: integer("duree_min").notNull(),
  mode: text("mode").notNull(),               // collectif (un créneau commun) | individuel (un créneau par personne)
  message: text("message"),
  statut: text("statut").notNull().default("en_attente"), // en_attente | a_valider | confirme | annule
  idCreneauRetenu: integer("id_creneau_retenu"),
  historique: jsonb("historique").$type<{ le: string; par: string; action: string; detail?: string }[]>().notNull().default([]),
  liens: jsonb("liens").$type<{ libelle: string; url: string }[]>().notNull().default([]), // lot 60
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});
export const rdvCreneaux = pgTable("rdv_creneaux", {
  id: serial("id").primaryKey(),
  idRdv: integer("id_rdv").notNull().references(() => rendezVous.id),
  debut: timestamp("debut", { withTimezone: true }).notNull(),
  fin: timestamp("fin", { withTimezone: true }).notNull(),
  actif: boolean("actif").notNull().default(true), // false après un report (jamais supprimé)
});
export const rdvParticipants = pgTable("rdv_participants", {
  id: serial("id").primaryKey(),
  idRdv: integer("id_rdv").notNull().references(() => rendezVous.id),
  idCollaborateur: integer("id_collaborateur").notNull().references(() => collaborateurs.idCollaborateur),
  idCreneau: integer("id_creneau"),
  statut: text("statut").notNull().default("invite"), // invite | choisi | confirme | indisponible
  commentaire: text("commentaire"),
  repondLe: timestamp("repond_le", { withTimezone: true }),
}, (t) => [uniqueIndex("rdv_participants_unique").on(t.idRdv, t.idCollaborateur)]);

/* ═══════════════ Lot 58 : retranscription d'entretien (visio) ═══════════════ */

/**
 * Entretien rattaché à un rendez-vous confirmé. Consentements tracés, segments de captation (arrêts à la demande d'un participant),
 * transcription brute (effacée à la clôture), formulaire type modifiable, prises de connaissance horodatées, PDF versé aux dossiers.
 */
export const entretiensRdv = pgTable("entretiens_rdv", {
  id: serial("id").primaryKey(),
  idRdv: integer("id_rdv").notNull().unique().references(() => rendezVous.id),
  idOrganisateur: integer("id_organisateur").notNull().references(() => utilisateurs.id),
  participants: jsonb("participants").$type<{ idCollaborateur: number; nom: string; idUtilisateur: number | null }[]>().notNull(),
  consentements: jsonb("consentements").$type<{ idUtilisateur: number; nom: string; decision: "accepte" | "refuse"; le: string }[]>().notNull().default([]),
  captation: text("captation").notNull().default("non_demarree"), // non_demarree | en_cours | suspendue | terminee
  segments: jsonb("segments").$type<{ debut: string; fin?: string; motif?: string }[]>().notNull().default([]),
  demandesArret: jsonb("demandes_arret").$type<{ idUtilisateur: number; nom: string; le: string; levee?: string }[]>().notNull().default([]),
  transcription: text("transcription"),
  transcriptionInfo: text("transcription_info"),
  formulaire: jsonb("formulaire").$type<Record<string, string>>(),
  redaction: text("redaction"), // ia_claude | pre_remplissage_local | manuelle
  statut: text("statut").notNull().default("preparation"), // preparation | en_cours | redaction | a_lire | clos
  prisesConnaissance: jsonb("prises_connaissance").$type<{ idUtilisateur: number; nom: string; le: string }[]>().notNull().default([]),
  documents: jsonb("documents").$type<Record<string, number>>().notNull().default({}),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  finaliseLe: timestamp("finalise_le", { withTimezone: true }),
  closLe: timestamp("clos_le", { withTimezone: true }),
});

/** Lot 59 : rapports personnalisés (module Reporting). */
export const rapports = pgTable("rapports", {
  id: serial("id").primaryKey(),
  titre: text("titre").notNull(),
  description: text("description").notNull().default(""),
  idProprietaire: integer("id_proprietaire").notNull().references(() => utilisateurs.id),
  definition: jsonb("definition").$type<{ colonnes: string[]; filtres: Record<string, string>; population: string }>().notNull(),
  partageUtilisateurs: jsonb("partage_utilisateurs").$type<number[]>().notNull().default([]),
  partageServices: jsonb("partage_services").$type<string[]>().notNull().default([]),
  idOrigine: integer("id_origine"),
  derniereGeneration: timestamp("derniere_generation", { withTimezone: true }),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  modifieLe: timestamp("modifie_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Lot 60 : pièces jointes d'un rendez-vous. */
export const rdvFichiers = pgTable("rdv_fichiers", {
  id: serial("id").primaryKey(),
  idRdv: integer("id_rdv").notNull().references(() => rendezVous.id),
  nomFichier: text("nom_fichier").notNull(),
  typeMime: text("type_mime").notNull(),
  tailleOctets: integer("taille_octets").notNull(),
  contenu: octets("contenu").notNull(),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Lot 61 : pièces jointes d'un signalement confidentiel (lues par les RH et l'auteur uniquement). */
export const rpsFichiers = pgTable("rps_fichiers", {
  id: serial("id").primaryKey(),
  idSignalement: integer("id_signalement").notNull().references(() => rpsSignalements.id),
  nomFichier: text("nom_fichier").notNull(),
  typeMime: text("type_mime").notNull(),
  tailleOctets: integer("taille_octets").notNull(),
  contenu: octets("contenu").notNull(),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/** Lot 63 : pièces transmises par le futur salarié (pièce d'identité, titre de séjour, photo). */
export const contratsPieces = pgTable("contrats_pieces", {
  id: serial("id").primaryKey(),
  idContrat: integer("id_contrat").notNull().references(() => contratsEmbauche.id),
  nature: text("nature").notNull(), // identite | titre_sejour | photo
  nomFichier: text("nom_fichier").notNull(),
  typeMime: text("type_mime").notNull(),
  tailleOctets: integer("taille_octets").notNull(),
  contenu: octets("contenu").notNull(),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

/* ============================== Cahiers de recette (lot 79) ============================== */

/** Campagne de recette : une exécution des cahiers (par exemple « Recette lot 79 »), sur l'environnement courant. */
export const recetteCampagnes = pgTable("recette_campagnes", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  environnement: text("environnement").notNull(), // production | recette
  statut: text("statut").notNull().default("en_cours"), // en_cours | close
  idCreateur: integer("id_createur").references(() => utilisateurs.id),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  closeLe: timestamp("close_le", { withTimezone: true }),
});

/** Résultat d'une étape de test : OK, KO ou non testée, avec commentaire (obligatoire si KO). */
export const recetteResultats = pgTable("recette_resultats", {
  id: serial("id").primaryKey(),
  idCampagne: integer("id_campagne").notNull().references(() => recetteCampagnes.id),
  cas: text("cas").notNull(),      // code du cas de test (ex. GTA-02)
  etape: integer("etape").notNull(),
  statut: text("statut").notNull(), // OK | KO | NT
  commentaire: text("commentaire"),
  idTesteur: integer("id_testeur").references(() => utilisateurs.id),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("recette_resultats_cle").on(t.idCampagne, t.cas, t.etape)]);

// ═══════════════ Lot 83 : gestion des badgeuses (GTA) ═══════════════
/**
 * Référentiel des établissements en base. Il reprend à l'identique la liste ETABLISSEMENTS (src/lib/organisation.ts), qui reste
 * la seule source : la table est alimentée depuis cette liste, pour que les badgeuses s'y rattachent par une clé étrangère.
 */
export const etablissements = pgTable("etablissements", {
  id: serial("id").primaryKey(),
  libelle: text("libelle").notNull().unique(),
  typeSite: text("type_site").notNull(), // Siège | Entrepôt | Magasin
  badgeage: boolean("badgeage").notNull().default(true), // false : population non soumise au badgeage (siège, cadres)
  ordre: integer("ordre").notNull().default(0),
});

/** Badgeuses (terminaux de pointage), chacune rattachée à un seul établissement. */
export const badgeuses = pgTable("badgeuses", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull().unique(),
  etablissementId: integer("etablissement_id").notNull().references(() => etablissements.id),
  statut: text("statut").notNull().default("ACTIVE"),
  derniereSynchronisation: timestamp("derniere_synchronisation", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("badgeuses_statut", sql`${t.statut} in ('ACTIVE', 'INACTIVE')`), index("badgeuses_etablissement").on(t.etablissementId)]);

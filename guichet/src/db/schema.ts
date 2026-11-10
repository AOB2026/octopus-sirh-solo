import { pgSchema, integer, serial, text, date, timestamp, jsonb } from "drizzle-orm/pg-core";

/**
 * Base du Guichet RH : schéma PostgreSQL « guichet », distinct des tables du SIRH.
 * Le Guichet ne lit ni n'écrit jamais dans les tables du SIRH : tout passe par les points d'entrée du SIRH.
 */
export const guichet = pgSchema("guichet");

/** Personnes connues du Guichet : fiche créée à la première connexion, d'après l'identité vérifiée par le SIRH. Aucun mot de passe ici. */
export const utilisateurs = guichet.table("utilisateurs", {
  id: serial("id").primaryKey(),
  idSirh: integer("id_sirh").notNull().unique(),
  idCollaborateur: integer("id_collaborateur"),
  email: text("email").notNull(),
  prenom: text("prenom").notNull().default(""),
  nom: text("nom").notNull().default(""),
  role: text("role").notNull(), // RH_ADMIN | MANAGER | COLLABORATEUR (rôle du SIRH, relu à chaque connexion)
  service: text("service"),
  derniereConnexion: timestamp("derniere_connexion", { withTimezone: true }).notNull().defaultNow(),
});

export const tickets = guichet.table("tickets", {
  id: serial("id").primaryKey(),
  numero: text("numero").notNull().unique(), // GRH-2026-0001 : sert de référence dans le SIRH
  type: text("type").notNull(),
  titre: text("titre").notNull(),
  description: text("description").notNull().default(""),
  donnees: jsonb("donnees").notNull(), // contenu structuré de la demande (selon le type)
  statut: text("statut").notNull().default("nouveau"),
  priorite: text("priorite").notNull().default("normale"),
  idDemandeur: integer("id_demandeur").notNull().references(() => utilisateurs.id),
  idTraitant: integer("id_traitant").references(() => utilisateurs.id),
  echeance: date("echeance"),
  rapportRobot: jsonb("rapport_robot"), // dernier compte rendu du robot (contrôle ou exécution)
  tentatives: integer("tentatives").notNull().default(0),
  traitePar: text("traite_par"), // robot | humain
  reponse: text("reponse"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
  clotureLe: timestamp("cloture_le", { withTimezone: true }),
});

/** Fil du ticket : chaque changement d'état, commentaire ou passage du robot. */
export const evenements = guichet.table("evenements", {
  id: serial("id").primaryKey(),
  idTicket: integer("id_ticket").notNull().references(() => tickets.id),
  auteur: text("auteur").notNull(), // utilisateur | robot | systeme
  idUtilisateur: integer("id_utilisateur").references(() => utilisateurs.id),
  type: text("type").notNull(),
  message: text("message").notNull(),
  detail: jsonb("detail"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});

export const reglages = guichet.table("reglages", {
  cle: text("cle").primaryKey(),
  valeur: jsonb("valeur").notNull(),
});

/** Journal des passages du robot. */
export const passagesRobot = guichet.table("passages_robot", {
  id: serial("id").primaryKey(),
  debut: timestamp("debut", { withTimezone: true }).notNull(),
  dureeMs: integer("duree_ms").notNull(),
  vus: integer("vus").notNull(),
  controles: integer("controles").notNull(),
  executes: integer("executes").notNull(),
  refus: integer("refus").notNull(),
  erreurs: integer("erreurs").notNull(),
  message: text("message"),
});

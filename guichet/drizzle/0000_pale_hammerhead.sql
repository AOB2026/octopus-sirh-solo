CREATE SCHEMA IF NOT EXISTS "guichet";
--> statement-breakpoint
CREATE TABLE "guichet"."evenements" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_ticket" integer NOT NULL,
	"auteur" text NOT NULL,
	"id_utilisateur" integer,
	"type" text NOT NULL,
	"message" text NOT NULL,
	"detail" jsonb,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guichet"."passages_robot" (
	"id" serial PRIMARY KEY NOT NULL,
	"debut" timestamp with time zone NOT NULL,
	"duree_ms" integer NOT NULL,
	"vus" integer NOT NULL,
	"controles" integer NOT NULL,
	"executes" integer NOT NULL,
	"refus" integer NOT NULL,
	"erreurs" integer NOT NULL,
	"message" text
);
--> statement-breakpoint
CREATE TABLE "guichet"."reglages" (
	"cle" text PRIMARY KEY NOT NULL,
	"valeur" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guichet"."tickets" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" text NOT NULL,
	"type" text NOT NULL,
	"titre" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"donnees" jsonb NOT NULL,
	"statut" text DEFAULT 'nouveau' NOT NULL,
	"priorite" text DEFAULT 'normale' NOT NULL,
	"id_demandeur" integer NOT NULL,
	"id_traitant" integer,
	"echeance" date,
	"rapport_robot" jsonb,
	"tentatives" integer DEFAULT 0 NOT NULL,
	"traite_par" text,
	"reponse" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL,
	"cloture_le" timestamp with time zone,
	CONSTRAINT "tickets_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "guichet"."utilisateurs" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_sirh" integer NOT NULL,
	"id_collaborateur" integer,
	"email" text NOT NULL,
	"prenom" text DEFAULT '' NOT NULL,
	"nom" text DEFAULT '' NOT NULL,
	"role" text NOT NULL,
	"service" text,
	"derniere_connexion" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "utilisateurs_id_sirh_unique" UNIQUE("id_sirh")
);
--> statement-breakpoint
ALTER TABLE "guichet"."evenements" ADD CONSTRAINT "evenements_id_ticket_tickets_id_fk" FOREIGN KEY ("id_ticket") REFERENCES "guichet"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guichet"."evenements" ADD CONSTRAINT "evenements_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "guichet"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guichet"."tickets" ADD CONSTRAINT "tickets_id_demandeur_utilisateurs_id_fk" FOREIGN KEY ("id_demandeur") REFERENCES "guichet"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guichet"."tickets" ADD CONSTRAINT "tickets_id_traitant_utilisateurs_id_fk" FOREIGN KEY ("id_traitant") REFERENCES "guichet"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
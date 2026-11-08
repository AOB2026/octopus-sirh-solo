CREATE TABLE "collaborateurs" (
	"id_collaborateur" integer PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"prenom" text NOT NULL,
	"email" text NOT NULL,
	"date_naissance" date NOT NULL,
	"date_embauche" date NOT NULL,
	"type_contrat" text NOT NULL,
	"code_service" text NOT NULL,
	"intitule_poste" text NOT NULL,
	"niveau_classification" text NOT NULL,
	"salaire_brut_mensuel" numeric(10, 2) NOT NULL,
	"taux_temps_travail" numeric(3, 2) NOT NULL,
	"solde_cp" numeric(6, 1) NOT NULL,
	"solde_rtt" numeric(6, 1) NOT NULL,
	"id_manager" integer,
	"profil_acces" text NOT NULL,
	"niveau_formation" text,
	"competences_cles" text,
	"date_fin_contrat" date,
	"statut" text DEFAULT 'en_poste' NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal_audit" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_utilisateur" integer,
	"action" text NOT NULL,
	"objet" text,
	"detail" jsonb,
	"par_substitution_de" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lots_import" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom_fichier" text NOT NULL,
	"lignes_lues" integer DEFAULT 0 NOT NULL,
	"lignes_importees" integer DEFAULT 0 NOT NULL,
	"lignes_rejetees" integer DEFAULT 0 NOT NULL,
	"rapport" jsonb,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parametres" (
	"cle" text PRIMARY KEY NOT NULL,
	"valeur" text NOT NULL,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "utilisateurs" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer,
	"email" text NOT NULL,
	"mot_de_passe_hash" text NOT NULL,
	"role" text NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "utilisateurs_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "journal_audit" ADD CONSTRAINT "journal_audit_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilisateurs" ADD CONSTRAINT "utilisateurs_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;
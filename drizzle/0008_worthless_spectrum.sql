CREATE TABLE "recrutement_historique" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_candidat" integer NOT NULL,
	"etape_de" text,
	"etape_vers" text NOT NULL,
	"motif" text,
	"id_utilisateur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recrutement_notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_candidat" integer NOT NULL,
	"id_auteur" integer,
	"texte" text NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recrutement_candidats" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_offre" integer NOT NULL,
	"prenom" text NOT NULL,
	"nom" text NOT NULL,
	"email" text,
	"telephone" text,
	"source" text DEFAULT 'Autre' NOT NULL,
	"cv_url" text,
	"competences" text,
	"etape" text DEFAULT 'nouveau' NOT NULL,
	"motif_refus" text,
	"date_integration" date,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recrutement_entretiens" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_candidat" integer NOT NULL,
	"id_interviewer" integer,
	"date_entretien" date NOT NULL,
	"heure" text NOT NULL,
	"lieu" text,
	"statut" text DEFAULT 'planifie' NOT NULL,
	"id_planificateur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recrutement_offres" (
	"id" serial PRIMARY KEY NOT NULL,
	"intitule" text NOT NULL,
	"code_service" text NOT NULL,
	"id_manager" integer,
	"type_contrat" text NOT NULL,
	"nb_postes" integer DEFAULT 1 NOT NULL,
	"description" text,
	"competences" text,
	"statut" text DEFAULT 'Brouillon' NOT NULL,
	"id_createur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"publiee_le" date,
	"cloturee_le" date
);
--> statement-breakpoint
CREATE TABLE "recrutement_onboarding" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_candidat" integer NOT NULL,
	"libelle" text NOT NULL,
	"responsable" text NOT NULL,
	"echeance" date,
	"fait" boolean DEFAULT false NOT NULL,
	"fait_le" date
);
--> statement-breakpoint
ALTER TABLE "recrutement_historique" ADD CONSTRAINT "recrutement_historique_id_candidat_recrutement_candidats_id_fk" FOREIGN KEY ("id_candidat") REFERENCES "public"."recrutement_candidats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_historique" ADD CONSTRAINT "recrutement_historique_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_notes" ADD CONSTRAINT "recrutement_notes_id_candidat_recrutement_candidats_id_fk" FOREIGN KEY ("id_candidat") REFERENCES "public"."recrutement_candidats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_notes" ADD CONSTRAINT "recrutement_notes_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_candidats" ADD CONSTRAINT "recrutement_candidats_id_offre_recrutement_offres_id_fk" FOREIGN KEY ("id_offre") REFERENCES "public"."recrutement_offres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_entretiens" ADD CONSTRAINT "recrutement_entretiens_id_candidat_recrutement_candidats_id_fk" FOREIGN KEY ("id_candidat") REFERENCES "public"."recrutement_candidats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_entretiens" ADD CONSTRAINT "recrutement_entretiens_id_interviewer_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_interviewer") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_entretiens" ADD CONSTRAINT "recrutement_entretiens_id_planificateur_utilisateurs_id_fk" FOREIGN KEY ("id_planificateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_offres" ADD CONSTRAINT "recrutement_offres_id_manager_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_manager") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_offres" ADD CONSTRAINT "recrutement_offres_id_createur_utilisateurs_id_fk" FOREIGN KEY ("id_createur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recrutement_onboarding" ADD CONSTRAINT "recrutement_onboarding_id_candidat_recrutement_candidats_id_fk" FOREIGN KEY ("id_candidat") REFERENCES "public"."recrutement_candidats"("id") ON DELETE no action ON UPDATE no action;
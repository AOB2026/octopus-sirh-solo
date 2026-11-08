CREATE TABLE "perf_campagnes" (
	"id" serial PRIMARY KEY NOT NULL,
	"intitule" text NOT NULL,
	"type_entretien" text NOT NULL,
	"annee" integer NOT NULL,
	"date_debut" date NOT NULL,
	"date_fin" date NOT NULL,
	"services" text,
	"statut" text DEFAULT 'Brouillon' NOT NULL,
	"id_createur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "perf_entretiens" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_campagne" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"id_manager" integer NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"date_entretien" date,
	"bilan_periode" text,
	"evaluation_competences" text,
	"souhaits_evolution" text,
	"besoins_formation" text,
	"synthese_manager" text,
	"note_globale" integer,
	"commentaire_collaborateur" text,
	"soumis_le" timestamp with time zone,
	"signe_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "perf_objectifs" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"id_entretien" integer,
	"intitule" text NOT NULL,
	"description" text,
	"echeance" date NOT NULL,
	"avancement" integer DEFAULT 0 NOT NULL,
	"statut" text DEFAULT 'en_cours' NOT NULL,
	"id_createur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "perf_potentiels" (
	"id_collaborateur" integer PRIMARY KEY NOT NULL,
	"niveau" integer NOT NULL,
	"id_utilisateur" integer,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "perf_campagnes" ADD CONSTRAINT "perf_campagnes_id_createur_utilisateurs_id_fk" FOREIGN KEY ("id_createur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_entretiens" ADD CONSTRAINT "perf_entretiens_id_campagne_perf_campagnes_id_fk" FOREIGN KEY ("id_campagne") REFERENCES "public"."perf_campagnes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_entretiens" ADD CONSTRAINT "perf_entretiens_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_entretiens" ADD CONSTRAINT "perf_entretiens_id_manager_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_manager") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_objectifs" ADD CONSTRAINT "perf_objectifs_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_objectifs" ADD CONSTRAINT "perf_objectifs_id_entretien_perf_entretiens_id_fk" FOREIGN KEY ("id_entretien") REFERENCES "public"."perf_entretiens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_objectifs" ADD CONSTRAINT "perf_objectifs_id_createur_utilisateurs_id_fk" FOREIGN KEY ("id_createur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_potentiels" ADD CONSTRAINT "perf_potentiels_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perf_potentiels" ADD CONSTRAINT "perf_potentiels_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
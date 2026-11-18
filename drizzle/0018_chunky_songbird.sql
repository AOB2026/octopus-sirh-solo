CREATE TABLE "datalab_executions" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_requete" integer,
	"id_utilisateur" integer,
	"definition" jsonb NOT NULL,
	"nb_lignes" integer NOT NULL,
	"duree_ms" integer NOT NULL,
	"export" boolean DEFAULT false NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "datalab_requetes" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"id_proprietaire" integer,
	"definition" jsonb NOT NULL,
	"partagee" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"derniere_execution" timestamp with time zone,
	"duree_ms" integer,
	"nb_lignes" integer,
	"resultat_controle" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paie_anomalies" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"controle" text NOT NULL,
	"libelle" text NOT NULL,
	"priorite" text NOT NULL,
	"valeur_detectee" text DEFAULT '' NOT NULL,
	"valeur_attendue" text DEFAULT '' NOT NULL,
	"statut" text DEFAULT 'ouverte' NOT NULL,
	"id_proprietaire" integer,
	"commentaire" text,
	"decision" text,
	"justificatif" text,
	"id_resolveur" integer,
	"resolu_le" timestamp with time zone,
	"detectee_le" timestamp with time zone DEFAULT now() NOT NULL,
	"vue_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paie_regles" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"nom" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"categorie" text NOT NULL,
	"origine" text NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"date_publication" date,
	"date_effet" date NOT NULL,
	"date_fin" date,
	"population" text DEFAULT '*' NOT NULL,
	"valeur" numeric(12, 4),
	"unite" text DEFAULT 'EUR/mois' NOT NULL,
	"conditions" text DEFAULT '' NOT NULL,
	"priorite" integer DEFAULT 0 NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"fictive" boolean DEFAULT false NOT NULL,
	"id_auteur" integer,
	"id_valideur" integer,
	"valide_le" timestamp with time zone,
	"commentaire_validation" text,
	"version" integer DEFAULT 1 NOT NULL,
	"id_precedente" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "datalab_executions" ADD CONSTRAINT "datalab_executions_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "datalab_requetes" ADD CONSTRAINT "datalab_requetes_id_proprietaire_utilisateurs_id_fk" FOREIGN KEY ("id_proprietaire") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_anomalies" ADD CONSTRAINT "paie_anomalies_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_anomalies" ADD CONSTRAINT "paie_anomalies_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_anomalies" ADD CONSTRAINT "paie_anomalies_id_proprietaire_utilisateurs_id_fk" FOREIGN KEY ("id_proprietaire") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_anomalies" ADD CONSTRAINT "paie_anomalies_id_resolveur_utilisateurs_id_fk" FOREIGN KEY ("id_resolveur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_regles" ADD CONSTRAINT "paie_regles_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_regles" ADD CONSTRAINT "paie_regles_id_valideur_utilisateurs_id_fk" FOREIGN KEY ("id_valideur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "paie_anomalies_cle" ON "paie_anomalies" USING btree ("id_periode","id_collaborateur","controle");
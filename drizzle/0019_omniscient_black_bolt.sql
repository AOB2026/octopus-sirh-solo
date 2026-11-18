CREATE TABLE "gta_badgeages" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"date" date NOT NULL,
	"heure" text NOT NULL,
	"sens" text NOT NULL,
	"terminal" text DEFAULT '' NOT NULL,
	"origine" text NOT NULL,
	"statut" text DEFAULT 'actif' NOT NULL,
	"id_precedent" integer,
	"motif" text,
	"id_auteur" integer,
	"id_traitement" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gta_journees" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"date" date NOT NULL,
	"statut" text DEFAULT 'a_valider' NOT NULL,
	"consigne" text DEFAULT '' NOT NULL,
	"commentaire" text DEFAULT '' NOT NULL,
	"resultat" jsonb,
	"id_valideur" integer,
	"valide_le" timestamp with time zone,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gta_periodes" (
	"id" serial PRIMARY KEY NOT NULL,
	"annee" integer NOT NULL,
	"mois" integer NOT NULL,
	"statut" text DEFAULT 'ouverte' NOT NULL,
	"resultat" jsonb,
	"id_cloture_par" integer,
	"cloture_le" timestamp with time zone,
	"motif_reouverture" text,
	"id_periode_paie" integer,
	"exporte_le" timestamp with time zone,
	"id_exporte_par" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gta_planning" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"date" date NOT NULL,
	"debut" text,
	"fin" text,
	"pause" integer DEFAULT 0 NOT NULL,
	"activite" text DEFAULT '' NOT NULL,
	"rayon" text DEFAULT '' NOT NULL,
	"statut" text DEFAULT 'actif' NOT NULL,
	"id_precedent" integer,
	"motif" text,
	"id_auteur" integer,
	"id_traitement" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gta_traitements" (
	"id" text PRIMARY KEY NOT NULL,
	"mode" text NOT NULL,
	"description" text NOT NULL,
	"perimetre" jsonb NOT NULL,
	"nb_lignes" integer NOT NULL,
	"statut" text DEFAULT 'applique' NOT NULL,
	"id_auteur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"id_annuleur" integer,
	"annule_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "gta_variables" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"date" date NOT NULL,
	"code" text NOT NULL,
	"quantite" numeric(10, 2) NOT NULL,
	"heure_debut" text,
	"heure_fin" text,
	"commentaire" text DEFAULT '' NOT NULL,
	"justificatif" text DEFAULT '' NOT NULL,
	"origine" text DEFAULT 'manuel' NOT NULL,
	"statut" text DEFAULT 'saisi' NOT NULL,
	"id_auteur" integer,
	"id_valideur" integer,
	"valide_le" timestamp with time zone,
	"id_traitement" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gta_badgeages" ADD CONSTRAINT "gta_badgeages_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_badgeages" ADD CONSTRAINT "gta_badgeages_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_journees" ADD CONSTRAINT "gta_journees_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_journees" ADD CONSTRAINT "gta_journees_id_valideur_utilisateurs_id_fk" FOREIGN KEY ("id_valideur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_periodes" ADD CONSTRAINT "gta_periodes_id_cloture_par_utilisateurs_id_fk" FOREIGN KEY ("id_cloture_par") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_periodes" ADD CONSTRAINT "gta_periodes_id_exporte_par_utilisateurs_id_fk" FOREIGN KEY ("id_exporte_par") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_planning" ADD CONSTRAINT "gta_planning_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_planning" ADD CONSTRAINT "gta_planning_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_traitements" ADD CONSTRAINT "gta_traitements_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_traitements" ADD CONSTRAINT "gta_traitements_id_annuleur_utilisateurs_id_fk" FOREIGN KEY ("id_annuleur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_variables" ADD CONSTRAINT "gta_variables_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_variables" ADD CONSTRAINT "gta_variables_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gta_variables" ADD CONSTRAINT "gta_variables_id_valideur_utilisateurs_id_fk" FOREIGN KEY ("id_valideur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gta_badgeages_collab_date" ON "gta_badgeages" USING btree ("id_collaborateur","date");--> statement-breakpoint
CREATE UNIQUE INDEX "gta_journees_cle" ON "gta_journees" USING btree ("id_collaborateur","date");--> statement-breakpoint
CREATE UNIQUE INDEX "gta_periodes_mois" ON "gta_periodes" USING btree ("annee","mois");--> statement-breakpoint
CREATE INDEX "gta_planning_collab_date" ON "gta_planning" USING btree ("id_collaborateur","date");--> statement-breakpoint
CREATE INDEX "gta_variables_collab_date" ON "gta_variables" USING btree ("id_collaborateur","date");
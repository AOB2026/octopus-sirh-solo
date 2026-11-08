CREATE TABLE "demandes_absence" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"type" text NOT NULL,
	"date_debut" date NOT NULL,
	"date_fin" date NOT NULL,
	"jours" numeric(5, 1) NOT NULL,
	"commentaire" text,
	"statut" text DEFAULT 'soumise' NOT NULL,
	"id_decideur" integer,
	"motif_decision" text,
	"decide_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mouvements_solde" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"type_solde" text NOT NULL,
	"jours" numeric(5, 1) NOT NULL,
	"motif" text NOT NULL,
	"id_demande" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "demandes_absence" ADD CONSTRAINT "demandes_absence_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demandes_absence" ADD CONSTRAINT "demandes_absence_id_decideur_utilisateurs_id_fk" FOREIGN KEY ("id_decideur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_solde" ADD CONSTRAINT "mouvements_solde_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_solde" ADD CONSTRAINT "mouvements_solde_id_demande_demandes_absence_id_fk" FOREIGN KEY ("id_demande") REFERENCES "public"."demandes_absence"("id") ON DELETE no action ON UPDATE no action;
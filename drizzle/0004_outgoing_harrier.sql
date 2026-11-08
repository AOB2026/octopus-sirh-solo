CREATE TABLE "visites_medicales" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"date_visite" date NOT NULL,
	"type" text NOT NULL,
	"id_saisisseur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "demandes_absence" ADD COLUMN "saisie_par" integer;--> statement-breakpoint
ALTER TABLE "visites_medicales" ADD CONSTRAINT "visites_medicales_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visites_medicales" ADD CONSTRAINT "visites_medicales_id_saisisseur_utilisateurs_id_fk" FOREIGN KEY ("id_saisisseur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demandes_absence" ADD CONSTRAINT "demandes_absence_saisie_par_utilisateurs_id_fk" FOREIGN KEY ("saisie_par") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
CREATE TABLE "rps_signalements" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"qualite" text NOT NULL,
	"id_auteur" integer NOT NULL,
	"id_concerne" integer,
	"description" text NOT NULL,
	"personnes_mises_en_cause" text,
	"souhaite_etre_rappele" boolean DEFAULT true NOT NULL,
	"statut" text DEFAULT 'recu' NOT NULL,
	"suivi" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rps_signalements" ADD CONSTRAINT "rps_signalements_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rps_signalements" ADD CONSTRAINT "rps_signalements_id_concerne_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_concerne") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;
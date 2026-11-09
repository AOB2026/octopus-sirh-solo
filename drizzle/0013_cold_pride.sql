CREATE TABLE "offboarding_taches" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"libelle" text NOT NULL,
	"responsable" text NOT NULL,
	"echeance" date,
	"fait" boolean DEFAULT false NOT NULL,
	"fait_le" date,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "offboarding_taches" ADD CONSTRAINT "offboarding_taches_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;
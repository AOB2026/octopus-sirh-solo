CREATE TABLE "rapports" (
	"id" serial PRIMARY KEY NOT NULL,
	"titre" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"id_proprietaire" integer NOT NULL,
	"definition" jsonb NOT NULL,
	"partage_utilisateurs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"partage_services" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"id_origine" integer,
	"derniere_generation" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rapports" ADD CONSTRAINT "rapports_id_proprietaire_utilisateurs_id_fk" FOREIGN KEY ("id_proprietaire") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
CREATE TABLE "actualites" (
	"id" serial PRIMARY KEY NOT NULL,
	"theme" text NOT NULL,
	"titre" text NOT NULL,
	"resume" text NOT NULL,
	"contenu" text DEFAULT '' NOT NULL,
	"date_evenement" date,
	"publie_le" date NOT NULL,
	"id_auteur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "actualites" ADD CONSTRAINT "actualites_id_auteur_utilisateurs_id_fk" FOREIGN KEY ("id_auteur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
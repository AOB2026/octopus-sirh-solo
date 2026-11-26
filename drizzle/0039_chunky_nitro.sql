CREATE TABLE "recette_campagnes" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"environnement" text NOT NULL,
	"statut" text DEFAULT 'en_cours' NOT NULL,
	"id_createur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"close_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "recette_resultats" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_campagne" integer NOT NULL,
	"cas" text NOT NULL,
	"etape" integer NOT NULL,
	"statut" text NOT NULL,
	"commentaire" text,
	"id_testeur" integer,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recette_campagnes" ADD CONSTRAINT "recette_campagnes_id_createur_utilisateurs_id_fk" FOREIGN KEY ("id_createur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recette_resultats" ADD CONSTRAINT "recette_resultats_id_campagne_recette_campagnes_id_fk" FOREIGN KEY ("id_campagne") REFERENCES "public"."recette_campagnes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recette_resultats" ADD CONSTRAINT "recette_resultats_id_testeur_utilisateurs_id_fk" FOREIGN KEY ("id_testeur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "recette_resultats_cle" ON "recette_resultats" USING btree ("id_campagne","cas","etape");
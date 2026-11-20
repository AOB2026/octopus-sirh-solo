CREATE TABLE "rps_fichiers" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_signalement" integer NOT NULL,
	"nom_fichier" text NOT NULL,
	"type_mime" text NOT NULL,
	"taille_octets" integer NOT NULL,
	"contenu" "bytea" NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rps_fichiers" ADD CONSTRAINT "rps_fichiers_id_signalement_rps_signalements_id_fk" FOREIGN KEY ("id_signalement") REFERENCES "public"."rps_signalements"("id") ON DELETE no action ON UPDATE no action;
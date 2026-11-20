CREATE TABLE "rdv_fichiers" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_rdv" integer NOT NULL,
	"nom_fichier" text NOT NULL,
	"type_mime" text NOT NULL,
	"taille_octets" integer NOT NULL,
	"contenu" "bytea" NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "demandes_absence" ADD COLUMN "sous_type" text;--> statement-breakpoint
ALTER TABLE "demandes_absence" ADD COLUMN "id_justificatif" integer;--> statement-breakpoint
ALTER TABLE "rendez_vous" ADD COLUMN "liens" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "rdv_fichiers" ADD CONSTRAINT "rdv_fichiers_id_rdv_rendez_vous_id_fk" FOREIGN KEY ("id_rdv") REFERENCES "public"."rendez_vous"("id") ON DELETE no action ON UPDATE no action;
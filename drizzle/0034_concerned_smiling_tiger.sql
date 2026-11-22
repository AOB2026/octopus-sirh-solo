CREATE TABLE "emplois" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"intitule" text NOT NULL,
	"code_service" text NOT NULL,
	"bu" text NOT NULL,
	"csp" text NOT NULL,
	"niveau_classification" text NOT NULL,
	"type_contrat" text DEFAULT 'CDI' NOT NULL,
	"date_fin_prevue" date,
	"code_grille" integer NOT NULL,
	"id_emploi_manager" integer,
	"fiche" jsonb,
	"id_origine" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emplois_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "postes" ADD COLUMN "id_emploi" integer;--> statement-breakpoint
ALTER TABLE "postes" ADD CONSTRAINT "postes_id_emploi_emplois_id_fk" FOREIGN KEY ("id_emploi") REFERENCES "public"."emplois"("id") ON DELETE no action ON UPDATE no action;
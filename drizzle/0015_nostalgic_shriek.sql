CREATE TABLE "paie_retenues" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"type" text NOT NULL,
	"libelle" text NOT NULL,
	"creancier" text,
	"reference" text,
	"montant_total" numeric(10, 2) NOT NULL,
	"mensualite" numeric(10, 2),
	"reste" numeric(10, 2) NOT NULL,
	"date_debut" date NOT NULL,
	"statut" text DEFAULT 'actif' NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paie_retenues_prelevements" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_retenue" integer NOT NULL,
	"id_periode" integer NOT NULL,
	"montant" numeric(10, 2) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "paie_retenues" ADD CONSTRAINT "paie_retenues_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_retenues_prelevements" ADD CONSTRAINT "paie_retenues_prelevements_id_retenue_paie_retenues_id_fk" FOREIGN KEY ("id_retenue") REFERENCES "public"."paie_retenues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_retenues_prelevements" ADD CONSTRAINT "paie_retenues_prelevements_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "paie_retenues_prel_cle" ON "paie_retenues_prelevements" USING btree ("id_retenue","id_periode");
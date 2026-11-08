CREATE TABLE "paie_bulletins" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"code_service" text NOT NULL,
	"classification" text NOT NULL,
	"lignes" jsonb NOT NULL,
	"brut_total" numeric(10, 2) NOT NULL,
	"cotisations_salariales" numeric(10, 2) NOT NULL,
	"mutuelle" numeric(10, 2) NOT NULL,
	"net_a_payer" numeric(10, 2) NOT NULL,
	"cotisations_patronales" numeric(10, 2) NOT NULL,
	"cout_employeur" numeric(10, 2) NOT NULL,
	"id_document" integer
);
--> statement-breakpoint
CREATE TABLE "paie_periodes" (
	"id" serial PRIMARY KEY NOT NULL,
	"annee" integer NOT NULL,
	"mois" integer NOT NULL,
	"statut" text DEFAULT 'en_cours' NOT NULL,
	"parametres" jsonb,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"validee_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "paie_variables" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"hs_nombre" numeric(6, 2) DEFAULT '0' NOT NULL,
	"hs_majoration" numeric(5, 2) DEFAULT '25' NOT NULL,
	"prime_montant" numeric(10, 2) DEFAULT '0' NOT NULL,
	"prime_libelle" text,
	"abs_non_rem_jours" numeric(5, 1) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "paie_bulletins" ADD CONSTRAINT "paie_bulletins_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_bulletins" ADD CONSTRAINT "paie_bulletins_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_bulletins" ADD CONSTRAINT "paie_bulletins_id_document_documents_id_fk" FOREIGN KEY ("id_document") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_variables" ADD CONSTRAINT "paie_variables_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_variables" ADD CONSTRAINT "paie_variables_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "paie_bulletins_cle" ON "paie_bulletins" USING btree ("id_periode","id_collaborateur");--> statement-breakpoint
CREATE UNIQUE INDEX "paie_periodes_mois" ON "paie_periodes" USING btree ("annee","mois");--> statement-breakpoint
CREATE UNIQUE INDEX "paie_variables_cle" ON "paie_variables" USING btree ("id_periode","id_collaborateur");
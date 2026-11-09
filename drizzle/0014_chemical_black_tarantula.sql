CREATE TABLE "paie_dossiers" (
	"id_collaborateur" integer PRIMARY KEY NOT NULL,
	"numero_secu" text,
	"iban" text,
	"bic" text,
	"mode_paiement" text DEFAULT 'virement' NOT NULL,
	"pas_mode" text DEFAULT 'neutre' NOT NULL,
	"pas_taux" numeric(5, 2) DEFAULT '0' NOT NULL,
	"mutuelle" text DEFAULT 'affilie' NOT NULL,
	"motif_dispense" text,
	"prevoyance" boolean DEFAULT true NOT NULL,
	"abonnement_transport" numeric(8, 2) DEFAULT '0' NOT NULL,
	"titres_restaurant" boolean DEFAULT true NOT NULL,
	"situation_familiale" text,
	"categorie" text,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paie_elements" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"libelle" text NOT NULL,
	"nature" text NOT NULL,
	"mode" text DEFAULT 'montant' NOT NULL,
	"valeur" numeric(10, 2) NOT NULL,
	"date_debut" date NOT NULL,
	"date_fin" date,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paie_variables_reg" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"hs_25" numeric(6, 2) DEFAULT '0' NOT NULL,
	"hs_50" numeric(6, 2) DEFAULT '0' NOT NULL,
	"hc_10" numeric(6, 2) DEFAULT '0' NOT NULL,
	"hc_25" numeric(6, 2) DEFAULT '0' NOT NULL,
	"abs_non_rem_jours" numeric(5, 1) DEFAULT '0' NOT NULL,
	"maladie_jours_ouvres" numeric(5, 1) DEFAULT '0' NOT NULL,
	"maladie_jours_indemnises" numeric(5, 1) DEFAULT '0' NOT NULL,
	"maladie_carence" numeric(5, 1) DEFAULT '0' NOT NULL,
	"maladie_maintien_pct" numeric(5, 2),
	"lignes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"verifie" boolean DEFAULT false NOT NULL,
	"commentaire" text
);
--> statement-breakpoint
ALTER TABLE "paie_bulletins" ADD COLUMN "moteur" text DEFAULT 'simplifie' NOT NULL;--> statement-breakpoint
ALTER TABLE "paie_bulletins" ADD COLUMN "detail" jsonb;--> statement-breakpoint
ALTER TABLE "paie_periodes" ADD COLUMN "moteur" text DEFAULT 'simplifie' NOT NULL;--> statement-breakpoint
ALTER TABLE "paie_dossiers" ADD CONSTRAINT "paie_dossiers_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_elements" ADD CONSTRAINT "paie_elements_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_variables_reg" ADD CONSTRAINT "paie_variables_reg_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_variables_reg" ADD CONSTRAINT "paie_variables_reg_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "paie_variables_reg_cle" ON "paie_variables_reg" USING btree ("id_periode","id_collaborateur");
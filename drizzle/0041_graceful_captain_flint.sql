CREATE TABLE "paie_cycle_etapes" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"etape" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"statut" text DEFAULT 'produite' NOT NULL,
	"nature" text DEFAULT 'normale' NOT NULL,
	"empreinte" text NOT NULL,
	"totaux" jsonb,
	"contenu" jsonb,
	"remplace" integer,
	"id_utilisateur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"transmise_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "paie_resultats" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"resultat" jsonb NOT NULL,
	"variables" jsonb NOT NULL,
	"empreinte" text NOT NULL,
	"calcule_le" timestamp with time zone DEFAULT now() NOT NULL,
	"id_utilisateur" integer
);
--> statement-breakpoint
CREATE TABLE "paie_variables_historique" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"avant" jsonb,
	"apres" jsonb NOT NULL,
	"source" text DEFAULT 'saisie' NOT NULL,
	"id_utilisateur" integer,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "paie_cycle_etapes" ADD CONSTRAINT "paie_cycle_etapes_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_cycle_etapes" ADD CONSTRAINT "paie_cycle_etapes_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_resultats" ADD CONSTRAINT "paie_resultats_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_resultats" ADD CONSTRAINT "paie_resultats_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_resultats" ADD CONSTRAINT "paie_resultats_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_variables_historique" ADD CONSTRAINT "paie_variables_historique_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_variables_historique" ADD CONSTRAINT "paie_variables_historique_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_variables_historique" ADD CONSTRAINT "paie_variables_historique_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "paie_resultats_cle" ON "paie_resultats" USING btree ("id_periode","id_collaborateur");
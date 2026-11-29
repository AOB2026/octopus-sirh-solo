CREATE TABLE "affectations_positions" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"id_poste" integer NOT NULL,
	"code_poste" text NOT NULL,
	"id_poste_ancien" integer,
	"code_ancien" text,
	"motif" text NOT NULL,
	"commentaire" text,
	"date_effet" date NOT NULL,
	"id_utilisateur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "onboarding" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "recrutement_offres" ADD COLUMN "localisation" text;--> statement-breakpoint
ALTER TABLE "recrutement_offres" ADD COLUMN "salaire_min" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "recrutement_offres" ADD COLUMN "salaire_max" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "affectations_positions" ADD CONSTRAINT "affectations_positions_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations_positions" ADD CONSTRAINT "affectations_positions_id_poste_postes_id_fk" FOREIGN KEY ("id_poste") REFERENCES "public"."postes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations_positions" ADD CONSTRAINT "affectations_positions_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
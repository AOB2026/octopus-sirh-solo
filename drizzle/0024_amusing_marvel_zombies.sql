CREATE TABLE "mobilite_choix" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"mode" text NOT NULL,
	"parametres" jsonb NOT NULL,
	"distance_km" numeric(6, 1) NOT NULL,
	"source_distance" text NOT NULL,
	"montant_mensuel" numeric(8, 2) NOT NULL,
	"detail" jsonb NOT NULL,
	"statut" text DEFAULT 'soumis' NOT NULL,
	"date_effet" date,
	"motif" text,
	"id_valideur" integer,
	"valide_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mobilite_choix" ADD CONSTRAINT "mobilite_choix_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobilite_choix" ADD CONSTRAINT "mobilite_choix_id_valideur_utilisateurs_id_fk" FOREIGN KEY ("id_valideur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
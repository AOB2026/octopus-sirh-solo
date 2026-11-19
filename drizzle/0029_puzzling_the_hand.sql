CREATE TABLE "entretiens_rdv" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_rdv" integer NOT NULL,
	"id_organisateur" integer NOT NULL,
	"participants" jsonb NOT NULL,
	"consentements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"captation" text DEFAULT 'non_demarree' NOT NULL,
	"segments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"demandes_arret" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"transcription" text,
	"transcription_info" text,
	"formulaire" jsonb,
	"redaction" text,
	"statut" text DEFAULT 'preparation' NOT NULL,
	"prises_connaissance" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"documents" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"finalise_le" timestamp with time zone,
	"clos_le" timestamp with time zone,
	CONSTRAINT "entretiens_rdv_id_rdv_unique" UNIQUE("id_rdv")
);
--> statement-breakpoint
ALTER TABLE "entretiens_rdv" ADD CONSTRAINT "entretiens_rdv_id_rdv_rendez_vous_id_fk" FOREIGN KEY ("id_rdv") REFERENCES "public"."rendez_vous"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entretiens_rdv" ADD CONSTRAINT "entretiens_rdv_id_organisateur_utilisateurs_id_fk" FOREIGN KEY ("id_organisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
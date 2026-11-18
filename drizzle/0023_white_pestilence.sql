CREATE TABLE "declarations" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"type" text NOT NULL,
	"donnees" jsonb NOT NULL,
	"ancien" jsonb,
	"justificatif" "bytea",
	"justificatif_nom" text,
	"justificatif_mime" text,
	"statut" text DEFAULT 'soumise' NOT NULL,
	"motif" text,
	"id_document" integer,
	"id_traitant" integer,
	"traite_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "declarations" ADD CONSTRAINT "declarations_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "declarations" ADD CONSTRAINT "declarations_id_document_documents_id_fk" FOREIGN KEY ("id_document") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "declarations" ADD CONSTRAINT "declarations_id_traitant_utilisateurs_id_fk" FOREIGN KEY ("id_traitant") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
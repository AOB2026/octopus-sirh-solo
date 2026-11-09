CREATE TABLE "demandes_admin" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"type" text NOT NULL,
	"commentaire" text,
	"statut" text DEFAULT 'soumise' NOT NULL,
	"reponse" text,
	"id_document" integer,
	"id_traitant" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"traite_le" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "demandes_admin" ADD CONSTRAINT "demandes_admin_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demandes_admin" ADD CONSTRAINT "demandes_admin_id_document_documents_id_fk" FOREIGN KEY ("id_document") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demandes_admin" ADD CONSTRAINT "demandes_admin_id_traitant_utilisateurs_id_fk" FOREIGN KEY ("id_traitant") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
CREATE TABLE "signatures_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"id_utilisateur" integer NOT NULL,
	"nom_saisi" text NOT NULL,
	"empreinte" text NOT NULL,
	"id_document" integer,
	"signe_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "signatures_documents" ADD CONSTRAINT "signatures_documents_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures_documents" ADD CONSTRAINT "signatures_documents_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures_documents" ADD CONSTRAINT "signatures_documents_id_document_documents_id_fk" FOREIGN KEY ("id_document") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signatures_documents_unique" ON "signatures_documents" USING btree ("document","version","id_collaborateur");
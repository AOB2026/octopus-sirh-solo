CREATE TABLE "coffre_comptes" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"email" text NOT NULL,
	"mot_de_passe_hash" text,
	"jeton_invitation" text,
	"jeton_expire" timestamp with time zone,
	"actif" boolean DEFAULT true NOT NULL,
	"dernier_acces" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coffre_comptes_id_collaborateur_unique" UNIQUE("id_collaborateur"),
	CONSTRAINT "coffre_comptes_email_unique" UNIQUE("email"),
	CONSTRAINT "coffre_comptes_jeton_invitation_unique" UNIQUE("jeton_invitation")
);
--> statement-breakpoint
CREATE TABLE "coffre_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_compte" integer NOT NULL,
	"source" text NOT NULL,
	"categorie" text NOT NULL,
	"titre" text NOT NULL,
	"nom_fichier" text NOT NULL,
	"type_mime" text NOT NULL,
	"contenu" "bytea" NOT NULL,
	"date_document" date,
	"depose_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coffre_comptes" ADD CONSTRAINT "coffre_comptes_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coffre_documents" ADD CONSTRAINT "coffre_documents_id_compte_coffre_comptes_id_fk" FOREIGN KEY ("id_compte") REFERENCES "public"."coffre_comptes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "coffre_documents_source" ON "coffre_documents" USING btree ("id_compte","source");
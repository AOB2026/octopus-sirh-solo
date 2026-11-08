CREATE TABLE "alertes_suivi" (
	"id" serial PRIMARY KEY NOT NULL,
	"cle" text NOT NULL,
	"statut" text NOT NULL,
	"id_utilisateur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"categorie" text NOT NULL,
	"nom_fichier" text NOT NULL,
	"type_mime" text NOT NULL,
	"taille_octets" integer NOT NULL,
	"contenu" "bytea" NOT NULL,
	"genere" boolean DEFAULT false NOT NULL,
	"id_deposant" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alertes_suivi" ADD CONSTRAINT "alertes_suivi_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_id_deposant_utilisateurs_id_fk" FOREIGN KEY ("id_deposant") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "alertes_suivi_cle" ON "alertes_suivi" USING btree ("cle");
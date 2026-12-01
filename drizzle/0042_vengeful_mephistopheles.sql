CREATE TABLE "badgeuses" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"etablissement_id" integer NOT NULL,
	"statut" text DEFAULT 'ACTIVE' NOT NULL,
	"derniere_synchronisation" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badgeuses_nom_unique" UNIQUE("nom"),
	CONSTRAINT "badgeuses_statut" CHECK ("badgeuses"."statut" in ('ACTIVE', 'INACTIVE'))
);
--> statement-breakpoint
CREATE TABLE "etablissements" (
	"id" serial PRIMARY KEY NOT NULL,
	"libelle" text NOT NULL,
	"type_site" text NOT NULL,
	"badgeage" boolean DEFAULT true NOT NULL,
	"ordre" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "etablissements_libelle_unique" UNIQUE("libelle")
);
--> statement-breakpoint
ALTER TABLE "badgeuses" ADD CONSTRAINT "badgeuses_etablissement_id_etablissements_id_fk" FOREIGN KEY ("etablissement_id") REFERENCES "public"."etablissements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "badgeuses_etablissement" ON "badgeuses" USING btree ("etablissement_id");
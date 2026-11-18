CREATE TABLE "contrats_embauche" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_poste" integer NOT NULL,
	"id_candidat" integer,
	"prenom" text NOT NULL,
	"nom" text NOT NULL,
	"email_perso" text NOT NULL,
	"date_naissance" date NOT NULL,
	"type_contrat" text NOT NULL,
	"date_debut" date NOT NULL,
	"date_fin" date,
	"salaire_brut" numeric(10, 2) NOT NULL,
	"taux_temps" numeric(3, 2) DEFAULT '1.00' NOT NULL,
	"statut" text DEFAULT 'attente_rh' NOT NULL,
	"etapes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"jeton" text,
	"jeton_expire" timestamp with time zone,
	"signature_salarie" jsonb,
	"id_collaborateur_cree" integer,
	"id_document" integer,
	"id_createur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contrats_embauche_jeton_unique" UNIQUE("jeton")
);
--> statement-breakpoint
CREATE TABLE "postes" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"intitule" text NOT NULL,
	"code_service" text NOT NULL,
	"bu" text NOT NULL,
	"etablissement" text NOT NULL,
	"csp" text NOT NULL,
	"niveau_classification" text NOT NULL,
	"type_contrat" text DEFAULT 'CDI' NOT NULL,
	"salaire_reference" numeric(10, 2),
	"id_manager_poste" integer,
	"statut" text DEFAULT 'ouvert' NOT NULL,
	"id_titulaire" integer,
	"id_origine" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "postes_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD CONSTRAINT "contrats_embauche_id_poste_postes_id_fk" FOREIGN KEY ("id_poste") REFERENCES "public"."postes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD CONSTRAINT "contrats_embauche_id_candidat_recrutement_candidats_id_fk" FOREIGN KEY ("id_candidat") REFERENCES "public"."recrutement_candidats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD CONSTRAINT "contrats_embauche_id_collaborateur_cree_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur_cree") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD CONSTRAINT "contrats_embauche_id_document_documents_id_fk" FOREIGN KEY ("id_document") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD CONSTRAINT "contrats_embauche_id_createur_utilisateurs_id_fk" FOREIGN KEY ("id_createur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "postes" ADD CONSTRAINT "postes_id_manager_poste_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_manager_poste") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "postes" ADD CONSTRAINT "postes_id_titulaire_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_titulaire") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;
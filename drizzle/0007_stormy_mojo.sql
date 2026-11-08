CREATE TABLE "formation_inscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_session" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"statut" text DEFAULT 'en_attente_manager' NOT NULL,
	"id_demandeur" integer,
	"motif" text,
	"id_decideur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "formation_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_formation" integer NOT NULL,
	"date_debut" date NOT NULL,
	"date_fin" date NOT NULL,
	"lieu" text,
	"places" integer NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "formations" (
	"id" serial PRIMARY KEY NOT NULL,
	"intitule" text NOT NULL,
	"objectifs" text,
	"duree_heures" numeric(6, 1) NOT NULL,
	"cout_unitaire" numeric(10, 2) DEFAULT '0' NOT NULL,
	"organisme" text NOT NULL,
	"type_formation" text NOT NULL,
	"domaine" text NOT NULL,
	"statut" text DEFAULT 'Planifiée' NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "habilitation_obtentions" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_habilitation" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"date_obtention" date NOT NULL,
	"date_expiration" date NOT NULL,
	"id_saisisseur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "habilitations" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"duree_validite_mois" integer NOT NULL,
	"services" text,
	"postes" text,
	"actif" boolean DEFAULT true NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "formation_inscriptions" ADD CONSTRAINT "formation_inscriptions_id_session_formation_sessions_id_fk" FOREIGN KEY ("id_session") REFERENCES "public"."formation_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formation_inscriptions" ADD CONSTRAINT "formation_inscriptions_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formation_inscriptions" ADD CONSTRAINT "formation_inscriptions_id_demandeur_utilisateurs_id_fk" FOREIGN KEY ("id_demandeur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formation_inscriptions" ADD CONSTRAINT "formation_inscriptions_id_decideur_utilisateurs_id_fk" FOREIGN KEY ("id_decideur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formation_sessions" ADD CONSTRAINT "formation_sessions_id_formation_formations_id_fk" FOREIGN KEY ("id_formation") REFERENCES "public"."formations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habilitation_obtentions" ADD CONSTRAINT "habilitation_obtentions_id_habilitation_habilitations_id_fk" FOREIGN KEY ("id_habilitation") REFERENCES "public"."habilitations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habilitation_obtentions" ADD CONSTRAINT "habilitation_obtentions_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habilitation_obtentions" ADD CONSTRAINT "habilitation_obtentions_id_saisisseur_utilisateurs_id_fk" FOREIGN KEY ("id_saisisseur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
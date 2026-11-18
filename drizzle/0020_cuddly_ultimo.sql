CREATE TABLE "infos_personnelles" (
	"id_collaborateur" integer PRIMARY KEY NOT NULL,
	"nom_usage" text,
	"adresse" text,
	"code_postal" text,
	"ville" text,
	"telephone" text,
	"email_perso" text,
	"situation_familiale" text,
	"enfants" integer DEFAULT 0 NOT NULL,
	"contact_urgence" text,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "preferences_utilisateurs" (
	"id_utilisateur" integer PRIMARY KEY NOT NULL,
	"langue" text DEFAULT 'fr' NOT NULL,
	"photo" text,
	"favoris" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"groupes_replies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"volet_droit" boolean DEFAULT true NOT NULL,
	"abonnements" jsonb DEFAULT '["actualites","formations","postes","seminaires","securite"]'::jsonb NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "infos_personnelles" ADD CONSTRAINT "infos_personnelles_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preferences_utilisateurs" ADD CONSTRAINT "preferences_utilisateurs_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
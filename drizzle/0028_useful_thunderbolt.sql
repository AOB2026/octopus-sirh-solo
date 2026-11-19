CREATE TABLE "rdv_creneaux" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_rdv" integer NOT NULL,
	"debut" timestamp with time zone NOT NULL,
	"fin" timestamp with time zone NOT NULL,
	"actif" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rdv_participants" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_rdv" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"id_creneau" integer,
	"statut" text DEFAULT 'invite' NOT NULL,
	"commentaire" text,
	"repond_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rendez_vous" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_organisateur" integer NOT NULL,
	"id_collab_organisateur" integer,
	"titre" text NOT NULL,
	"type" text NOT NULL,
	"modalite" text NOT NULL,
	"lieu" text,
	"lien_visio" text,
	"duree_min" integer NOT NULL,
	"mode" text NOT NULL,
	"message" text,
	"statut" text DEFAULT 'en_attente' NOT NULL,
	"id_creneau_retenu" integer,
	"historique" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rdv_creneaux" ADD CONSTRAINT "rdv_creneaux_id_rdv_rendez_vous_id_fk" FOREIGN KEY ("id_rdv") REFERENCES "public"."rendez_vous"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rdv_participants" ADD CONSTRAINT "rdv_participants_id_rdv_rendez_vous_id_fk" FOREIGN KEY ("id_rdv") REFERENCES "public"."rendez_vous"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rdv_participants" ADD CONSTRAINT "rdv_participants_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rendez_vous" ADD CONSTRAINT "rendez_vous_id_organisateur_utilisateurs_id_fk" FOREIGN KEY ("id_organisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rendez_vous" ADD CONSTRAINT "rendez_vous_id_collab_organisateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collab_organisateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rdv_participants_unique" ON "rdv_participants" USING btree ("id_rdv","id_collaborateur");
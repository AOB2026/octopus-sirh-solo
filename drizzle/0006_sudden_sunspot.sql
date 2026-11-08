CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_utilisateur" integer NOT NULL,
	"titre" text NOT NULL,
	"message" text,
	"lien" text,
	"lue" boolean DEFAULT false NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;
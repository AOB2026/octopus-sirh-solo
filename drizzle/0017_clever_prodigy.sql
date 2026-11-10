CREATE TABLE "conges_acquisitions" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"id_periode" integer NOT NULL,
	"cp" numeric(6, 2) NOT NULL,
	"rtt" numeric(6, 2) NOT NULL,
	"cp_credite" numeric(6, 1) NOT NULL,
	"rtt_credite" numeric(6, 1) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paie_rectifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_periode" integer NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"numero" integer NOT NULL,
	"motif" text NOT NULL,
	"ancien_detail" jsonb NOT NULL,
	"id_document_ancien" integer,
	"ecart_brut" numeric(10, 2) NOT NULL,
	"ecart_net" numeric(10, 2) NOT NULL,
	"ecart_cout" numeric(10, 2) NOT NULL,
	"id_utilisateur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conges_acquisitions" ADD CONSTRAINT "conges_acquisitions_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conges_acquisitions" ADD CONSTRAINT "conges_acquisitions_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_rectifications" ADD CONSTRAINT "paie_rectifications_id_periode_paie_periodes_id_fk" FOREIGN KEY ("id_periode") REFERENCES "public"."paie_periodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_rectifications" ADD CONSTRAINT "paie_rectifications_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paie_rectifications" ADD CONSTRAINT "paie_rectifications_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conges_acq_cle" ON "conges_acquisitions" USING btree ("id_collaborateur","id_periode");
CREATE TABLE "cles_api" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"prefixe" text NOT NULL,
	"empreinte" text NOT NULL,
	"portees" jsonb NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"dernier_usage_le" timestamp with time zone,
	CONSTRAINT "cles_api_empreinte_unique" UNIQUE("empreinte")
);
--> statement-breakpoint
CREATE TABLE "cycles_affectations" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_collaborateur" integer NOT NULL,
	"id_cycle" integer NOT NULL,
	"date_debut" date NOT NULL,
	"date_fin" date,
	"motif" text DEFAULT '' NOT NULL,
	"origine" text DEFAULT 'manuel' NOT NULL,
	"reference" text,
	"id_utilisateur" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cycles_horaires" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"libelle" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"semaines" jsonb NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cycles_horaires_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "robot_executions" (
	"id" serial PRIMARY KEY NOT NULL,
	"cle" text NOT NULL,
	"action" text NOT NULL,
	"reference" text,
	"statut" text NOT NULL,
	"detail" jsonb,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cycles_affectations" ADD CONSTRAINT "cycles_affectations_id_collaborateur_collaborateurs_id_collaborateur_fk" FOREIGN KEY ("id_collaborateur") REFERENCES "public"."collaborateurs"("id_collaborateur") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycles_affectations" ADD CONSTRAINT "cycles_affectations_id_cycle_cycles_horaires_id_fk" FOREIGN KEY ("id_cycle") REFERENCES "public"."cycles_horaires"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycles_affectations" ADD CONSTRAINT "cycles_affectations_id_utilisateur_utilisateurs_id_fk" FOREIGN KEY ("id_utilisateur") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cycles_aff_reference" ON "cycles_affectations" USING btree ("reference","id_collaborateur");
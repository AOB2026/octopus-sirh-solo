CREATE TABLE "modeles_courrier" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"libelle" text NOT NULL,
	"objet" text NOT NULL,
	"corps" text NOT NULL,
	"systeme" boolean DEFAULT false NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modeles_courrier_code_unique" UNIQUE("code")
);

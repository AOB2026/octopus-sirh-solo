CREATE TABLE "contrats_pieces" (
	"id" serial PRIMARY KEY NOT NULL,
	"id_contrat" integer NOT NULL,
	"nature" text NOT NULL,
	"nom_fichier" text NOT NULL,
	"type_mime" text NOT NULL,
	"taille_octets" integer NOT NULL,
	"contenu" "bytea" NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contrats_embauche" ALTER COLUMN "date_naissance" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ALTER COLUMN "statut" SET DEFAULT 'creation';--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "periode_essai" text;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "id_rh_en_charge" integer;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "redacteurs" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "commentaires" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "jeton_infos" text;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "jeton_infos_expire" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "infos_salarie" jsonb;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "infos_soumises_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD COLUMN "courriels" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "postes" ADD COLUMN "fiche_poste" text;--> statement-breakpoint
ALTER TABLE "contrats_pieces" ADD CONSTRAINT "contrats_pieces_id_contrat_contrats_embauche_id_fk" FOREIGN KEY ("id_contrat") REFERENCES "public"."contrats_embauche"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD CONSTRAINT "contrats_embauche_id_rh_en_charge_utilisateurs_id_fk" FOREIGN KEY ("id_rh_en_charge") REFERENCES "public"."utilisateurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrats_embauche" ADD CONSTRAINT "contrats_embauche_jeton_infos_unique" UNIQUE("jeton_infos");
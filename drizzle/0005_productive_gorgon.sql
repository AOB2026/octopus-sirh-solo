ALTER TABLE "documents" ADD COLUMN "date_document" date;--> statement-breakpoint
ALTER TABLE "utilisateurs" ADD COLUMN "mdp_a_changer" boolean DEFAULT true NOT NULL;
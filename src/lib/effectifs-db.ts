import { eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs } from "@/db/schema";
import { statistiquesEffectifs } from "./effectifs";
import type { Acteur } from "./gta-db";

/** Statistiques sur les personnes en poste. Réservé aux RH (ancienneté et âge individuels sous-jacents). */
export async function statsEffectifs(db: Db, a: Acteur, ref: string) {
  if (a.role !== "RH_ADMIN") return null;
  const l = await db.select().from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  return statistiquesEffectifs(l.map((c) => ({ typeContrat: c.typeContrat, codeService: c.codeService, niveauClassification: c.niveauClassification, dateNaissance: c.dateNaissance, dateEmbauche: c.dateEmbauche })), ref);
}

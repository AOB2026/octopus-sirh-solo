import { eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { parametres } from "@/db/schema";
import { aujourdhuiParis } from "./gta";
import { lireDate } from "./import-csv";

export const CLE_DATE_REFERENCE = "date_reference";

/** Date utilisée pour tous les calculs de temps. Par défaut : aujourd'hui, modifiable pour une démonstration. */
export async function getDateReference(db: Db): Promise<{ date: string; simulee: boolean }> {
  const [p] = await db.select().from(parametres).where(eq(parametres.cle, CLE_DATE_REFERENCE));
  const valide = p ? lireDate(p.valeur) : null;
  return valide ? { date: valide, simulee: true } : { date: aujourdhuiParis(), simulee: false };
}

export async function setDateReference(db: Db, iso: string | null): Promise<void> {
  if (!iso) {
    await db.delete(parametres).where(eq(parametres.cle, CLE_DATE_REFERENCE));
    return;
  }
  await db.insert(parametres)
    .values({ cle: CLE_DATE_REFERENCE, valeur: iso, description: "Date de référence simulée pour les calculs (alertes, ancienneté, semaine en cours...)" })
    .onConflictDoUpdate({ target: parametres.cle, set: { valeur: iso } });
}

export type Entreprise = { nom: string; adresse: string; signataire: string; fonctionSignataire: string };
const DEF_ENTREPRISE: Entreprise = {
  nom: "Octopus Distribution (société fictive)", adresse: "1 rue de l'Exemple, 75000 Paris",
  signataire: "La Direction des Ressources Humaines", fonctionSignataire: "Direction des Ressources Humaines",
};
const CLES_ENTREPRISE: Record<keyof Entreprise, string> = {
  nom: "entreprise_nom", adresse: "entreprise_adresse", signataire: "entreprise_signataire", fonctionSignataire: "entreprise_fonction_signataire",
};

export async function getEntreprise(db: Db): Promise<Entreprise> {
  const lignes = await db.select().from(parametres);
  const m = new Map(lignes.map((l) => [l.cle, l.valeur]));
  const e = { ...DEF_ENTREPRISE };
  for (const k of Object.keys(CLES_ENTREPRISE) as (keyof Entreprise)[]) e[k] = m.get(CLES_ENTREPRISE[k]) || e[k];
  return e;
}

export async function setEntreprise(db: Db, e: Entreprise): Promise<void> {
  for (const k of Object.keys(CLES_ENTREPRISE) as (keyof Entreprise)[]) {
    const v = e[k].trim().slice(0, 200) || DEF_ENTREPRISE[k];
    await db.insert(parametres).values({ cle: CLES_ENTREPRISE[k], valeur: v, description: "Identité de l'entreprise (en-tête des documents PDF)" })
      .onConflictDoUpdate({ target: parametres.cle, set: { valeur: v } });
  }
}

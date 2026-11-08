import { and, asc, ilike, or } from "drizzle-orm";
import { collaborateurs } from "@/db/schema";
import type { Db } from "@/db/connect";
import { porteeCollaborateurs } from "./droits";
import type { Session } from "./session";

export type ResultatPersonne = { id: number; nom: string; prenom: string; poste: string; service: string; contrat: string; email: string };

/** Recherche globale : personnes visibles par l'utilisateur (même périmètre que la liste des collaborateurs). */
export async function chercherPersonnes(db: Db, s: Session, q: string, limite = 30): Promise<ResultatPersonne[]> {
  const t = q.trim().replace(/[%_]/g, "");
  if (t.length < 2) return [];
  const m = `%${t}%`;
  return db.select({ id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, poste: collaborateurs.intitulePoste, service: collaborateurs.codeService, contrat: collaborateurs.typeContrat, email: collaborateurs.email })
    .from(collaborateurs)
    .where(and(porteeCollaborateurs(s), or(ilike(collaborateurs.nom, m), ilike(collaborateurs.prenom, m), ilike(collaborateurs.intitulePoste, m), ilike(collaborateurs.codeService, m), ilike(collaborateurs.email, m), ilike(collaborateurs.competencesCles, m))))
    .orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom)).limit(limite);
}

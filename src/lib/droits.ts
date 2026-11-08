import { and, eq, or, type SQL } from "drizzle-orm";
import { collaborateurs } from "@/db/schema";
import type { Session } from "./session";

/** Qui peut voir quelle fiche : RH_ADMIN tout, MANAGER son équipe directe et lui-même, COLLABORATEUR lui-même. */
export function porteeCollaborateurs(s: Pick<Session, "role" | "idCollaborateur">): SQL | undefined {
  if (s.role === "RH_ADMIN") return undefined;
  if (s.idCollaborateur === null) return eq(collaborateurs.idCollaborateur, -1);
  if (s.role === "MANAGER") {
    return or(eq(collaborateurs.idCollaborateur, s.idCollaborateur), eq(collaborateurs.idManager, s.idCollaborateur));
  }
  return eq(collaborateurs.idCollaborateur, s.idCollaborateur);
}

export const peutVoirSalaire = (s: Session, idCible: number) =>
  s.role === "RH_ADMIN" || s.idCollaborateur === idCible;

export { and };

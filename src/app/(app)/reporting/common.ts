import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { destinataires, valeursFiltres } from "@/lib/reporting-db";

export async function contexte() {
  const s = await exigerRole("RH_ADMIN", "MANAGER"), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const [ref, vals, dest] = await Promise.all([getDateReference(db), valeursFiltres(db, a), destinataires(db)]);
  return { db, a, ref: ref.date, vals, dest: dest.filter((d) => d.id !== s.idUtilisateur), rh: s.role === "RH_ADMIN" };
}
export type SP = Promise<Record<string, string | string[] | undefined>>;
export const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

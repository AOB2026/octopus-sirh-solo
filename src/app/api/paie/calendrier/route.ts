import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { paieBulletins, collaborateurs } from "@/db/schema";
import { getSession } from "@/lib/session";
import { calculerPeriode } from "@/lib/paie-reg-db";
import type { CalendrierPaie } from "@/lib/calendrier-paie";

export const dynamic = "force-dynamic";
/**
 * Calendrier mensuel d'un bulletin (JSON). Accès : RH, le salarié lui-même, son manager direct.
 * Bulletin validé : calendrier figé dans le bulletin ; sinon calcul provisoire (RH uniquement).
 * Les absences n'apparaissent que sous forme de catégorie générique (jamais de motif).
 */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ erreur: "Non connecté" }, { status: 401 });
  const u = new URL(req.url), idP = Number(u.searchParams.get("periode")), idC = Number(u.searchParams.get("collaborateur"));
  if (!Number.isInteger(idP) || !Number.isInteger(idC)) return Response.json({ erreur: "Paramètres periode et collaborateur attendus (entiers)." }, { status: 400 });
  const db = await getDb();
  let autorise = s.role === "RH_ADMIN" || s.idCollaborateur === idC;
  if (!autorise && s.role === "MANAGER") {
    const [c] = await db.select({ m: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idC));
    autorise = c?.m === s.idCollaborateur;
  }
  if (!autorise) return Response.json({ erreur: "Accès refusé" }, { status: 403 });
  const [b] = await db.select({ detail: paieBulletins.detail }).from(paieBulletins).where(and(eq(paieBulletins.idPeriode, idP), eq(paieBulletins.idCollaborateur, idC)));
  const fige = (b?.detail as { calendrier?: CalendrierPaie } | null)?.calendrier;
  if (fige) return Response.json({ statut: "valide", calendrier: fige }, { headers: { "Cache-Control": "private, no-store" } });
  if (s.role !== "RH_ADMIN") return Response.json({ erreur: "Bulletin non encore validé" }, { status: 404 });
  const calc = await calculerPeriode(db, idP, undefined, [idC]);
  if (!calc || !calc.lignes.length) return Response.json({ erreur: "Introuvable" }, { status: 404 });
  return Response.json({ statut: "provisoire", calendrier: calc.lignes[0].calendrier }, { headers: { "Cache-Control": "private, no-store" } });
}

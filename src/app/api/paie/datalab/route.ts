import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { executerRequete } from "@/lib/datalab-db";
import type { Definition } from "@/lib/datalab";

export const dynamic = "force-dynamic";
/**
 * Exécution d'une requête DataLab (JSON). Corps : { definition, idRequete? }.
 * Aucun SQL : la définition est vérifiée contre la liste blanche des vues ; lecture seule ; exécution journalisée ; RH uniquement.
 */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ erreur: "Non connecté" }, { status: 401 });
  if (s.role !== "RH_ADMIN") return Response.json({ erreur: "Accès refusé" }, { status: 403 });
  let corps: { definition?: Definition; idRequete?: number };
  try { corps = await req.json(); } catch { return Response.json({ erreur: "JSON invalide" }, { status: 400 }); }
  const d = corps.definition;
  if (!d || typeof d !== "object" || typeof d.vue !== "string" || !Array.isArray(d.periodes) || !Array.isArray(d.champs) || !Array.isArray(d.filtres) || !Array.isArray(d.groupe) || !Array.isArray(d.agregations) || typeof d.limite !== "number")
    return Response.json({ erreur: "Définition incomplète : vue, periodes, champs, filtres, groupe, agregations, limite attendus." }, { status: 400 });
  const r = await executerRequete(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, d, { idRequete: Number.isInteger(corps.idRequete) ? corps.idRequete : null });
  if (!r.ok) return Response.json({ erreur: r.erreur }, { status: 422 });
  return Response.json(r.resultat, { headers: { "Cache-Control": "private, no-store" } });
}

import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { modeleImport } from "@/lib/paie-reg-db";

export const dynamic = "force-dynamic";
/** Modèle CSV à remplir pour l'import en masse des variables d'une période de paie complète. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const id = Number(new URL(req.url).searchParams.get("periode"));
  const csv = Number.isInteger(id) ? await modeleImport(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id) : null;
  if (!csv) return new Response("Introuvable", { status: 404 });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="variables-paie-${id}.csv"`, "Cache-Control": "private, no-store" } });
}

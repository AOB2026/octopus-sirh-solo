import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { lireDefinition, lireParametres } from "@/lib/reporting";
import { exporterExcel, lireRapport } from "@/lib/reporting-db";

export const dynamic = "force-dynamic";
/** Export Excel d'un rapport (réglages passés dans l'URL ; `id` pour un rapport enregistré). */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, db = await getDb();
  const u = new URL(req.url).searchParams;
  const id = Number(u.get("id")) || undefined;
  const r = id ? await lireRapport(db, a, id) : null;
  if (id && !r) return new Response("Introuvable", { status: 404 });
  const def = lireDefinition(u), p = lireParametres(u, (await getDateReference(db)).date);
  const titre = (u.get("titre") || r?.rapport.titre || "Rapport").slice(0, 120);
  const x = await exporterExcel(db, a, def, p, titre, id);
  if (!x) return new Response(def.colonnes.length ? "Accès refusé" : "Choisissez au moins une colonne", { status: def.colonnes.length ? 403 : 400 });
  const nom = `${titre.normalize("NFD").replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "rapport"}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(new Uint8Array(x), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

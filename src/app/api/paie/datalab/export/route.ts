import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { executerRequete } from "@/lib/datalab-db";
import { definitionDepuisParams, vue } from "@/lib/datalab";
import { genererXlsx, neutreTexte } from "@/lib/xlsx";

export const dynamic = "force-dynamic";
/** Export XLSX d'une requête DataLab (mêmes paramètres que l'écran) : RH uniquement, 5 000 lignes au plus, extraction journalisée. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const u = new URL(req.url), d = definitionDepuisParams(u.searchParams, null), idRequete = Number(u.searchParams.get("requete")) || null;
  const r = await executerRequete(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, d, { export: true, idRequete });
  if (!r.ok) return new Response(r.erreur, { status: 422 });
  const res = r.resultat;
  const xlsx = await genererXlsx(`DataLab Paie - ${vue(d.vue)?.libelle ?? d.vue}`, [{
    nom: "Résultat", colonnes: res.colonnes.map((c) => ({ titre: c.libelle, cle: c.cle, format: c.type === "nombre" ? "decimal" as const : "texte" as const })),
    lignes: res.lignes.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, typeof v === "string" ? neutreTexte(v) : v]))),
  }]);
  return new Response(Buffer.from(xlsx), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="datalab-paie-${d.vue}.xlsx"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

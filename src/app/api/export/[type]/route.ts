import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference, getEntreprise } from "@/lib/parametres";
import { donneesExport, TITRES_EXPORT, TYPES_EXPORT, type TypeExport } from "@/lib/export-db";
import { genererXlsx } from "@/lib/xlsx";
import { genererPdfTableau } from "@/lib/export-pdf";

export const dynamic = "force-dynamic";

/** GET /api/export/{collaborateurs|absences|pilotage}?format=xlsx|pdf — les données sont toujours limitées à la portée de l'utilisateur connecté. */
export async function GET(req: Request, { params }: { params: Promise<{ type: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const { type } = await params;
  const format = new URL(req.url).searchParams.get("format") ?? "xlsx";
  if (!(TYPES_EXPORT as readonly string[]).includes(type) || !["xlsx", "pdf"].includes(format)) return new Response("Introuvable", { status: 404 });
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const feuilles = await donneesExport(db, s, type as TypeExport, ref);
  if (!feuilles) return new Response("Introuvable", { status: 404 });
  const titre = TITRES_EXPORT[type as TypeExport];
  const entetes = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (format === "pdf") {
    const pdf = await genererPdfTableau(titre, feuilles, await getEntreprise(db), ref);
    return new Response(new Uint8Array(pdf), { headers: { ...entetes, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${type}-${ref}.pdf"` } });
  }
  const xlsx = await genererXlsx(titre, feuilles);
  return new Response(new Uint8Array(xlsx), { headers: { ...entetes, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${type}-${ref}.xlsx"` } });
}

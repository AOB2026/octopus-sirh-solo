import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { feuilleEmplois, feuillePositions } from "@/lib/entree-db";
import { genererXlsx } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/** GET /api/entree/{emplois|positions} : export Excel des codes emploi ou des codes positions (RH uniquement ; les filtres de la page sont repris). */
export async function GET(req: Request, { params }: { params: Promise<{ type: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Réservé à la RH", { status: 403 });
  const { type } = await params;
  if (type !== "emplois" && type !== "positions") return new Response("Introuvable", { status: 404 });
  const db = await getDb(), ref = (await getDateReference(db)).date;
  const u = new URL(req.url).searchParams, g = (k: string) => u.get(k) || undefined;
  const feuille = type === "emplois" ? await feuilleEmplois(db) : await feuillePositions(db, { emploi: g("emploi"), societe: g("societe"), manager: g("manager"), service: g("service"), statut: g("statut"), q: g("q") });
  const xlsx = await genererXlsx(type === "emplois" ? "Codes emploi" : "Codes positions", [feuille]);
  return new Response(new Uint8Array(xlsx), { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="codes-${type}-${ref}.xlsx"` } });
}

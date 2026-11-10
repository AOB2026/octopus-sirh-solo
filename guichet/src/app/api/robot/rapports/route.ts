import { getDb } from "@/db";
import { cleRobotValide } from "@/lib/session";
import { enregistrerRapport } from "@/lib/tickets-db";
export const dynamic = "force-dynamic";
/** Compte rendu du robot pour un ticket : le Guichet décide seul de la suite (validation, clôture, retour au demandeur). */
export async function POST(req: Request) {
  if (!cleRobotValide(req.headers.get("authorization"))) return Response.json({ ok: false, erreur: "Clé du robot absente ou invalide." }, { status: 401 });
  let c: { numero?: unknown; rapport?: unknown };
  try { c = await req.json(); } catch { return Response.json({ ok: false, erreur: "Demande illisible." }, { status: 400 }); }
  if (typeof c?.numero !== "string" || !c.rapport || typeof c.rapport !== "object") return Response.json({ ok: false, erreur: "Demande illisible." }, { status: 400 });
  const r = await enregistrerRapport(await getDb(), c.numero, c.rapport as never);
  return Response.json(r, { status: r.ok ? 200 : 422 });
}

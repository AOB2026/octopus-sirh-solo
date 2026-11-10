import { getDb } from "@/db";
import { cleRobotValide } from "@/lib/session";
import { enregistrerPassage, type BilanPassage } from "@/lib/tickets-db";
export const dynamic = "force-dynamic";
const n = (x: unknown) => (Number.isFinite(Number(x)) ? Math.max(0, Math.round(Number(x))) : 0);
/** Bilan d'un passage du robot (journal). */
export async function POST(req: Request) {
  if (!cleRobotValide(req.headers.get("authorization"))) return Response.json({ ok: false }, { status: 401 });
  let c: Partial<BilanPassage>;
  try { c = await req.json(); } catch { return Response.json({ ok: false }, { status: 400 }); }
  const debut = new Date(String(c?.debut));
  await enregistrerPassage(await getDb(), { debut: (Number.isNaN(debut.getTime()) ? new Date() : debut).toISOString(), dureeMs: n(c.dureeMs), vus: n(c.vus), controles: n(c.controles), executes: n(c.executes), refus: n(c.refus), erreurs: n(c.erreurs), message: typeof c.message === "string" ? c.message : null });
  return Response.json({ ok: true });
}

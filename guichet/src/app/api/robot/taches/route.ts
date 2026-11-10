import { getDb } from "@/db";
import { cleRobotValide } from "@/lib/session";
import { tachesRobot } from "@/lib/tickets-db";
export const dynamic = "force-dynamic";
/** Demandes que le robot doit contrôler ou exécuter. */
export async function GET(req: Request) {
  if (!cleRobotValide(req.headers.get("authorization"))) return Response.json({ ok: false, erreur: "Clé du robot absente ou invalide." }, { status: 401 });
  return Response.json(await tachesRobot(await getDb()), { headers: { "Cache-Control": "no-store" } });
}

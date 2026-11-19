import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { exporterMesDonnees } from "@/lib/rgpd-db";

export const dynamic = "force-dynamic";
/** Export des données personnelles de la personne connectée (droit d'accès et portabilité). */
export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const d = await exporterMesDonnees(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  return new Response(JSON.stringify(d, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="mes-donnees-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

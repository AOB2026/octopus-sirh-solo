import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { exportVisitesCsv } from "@/lib/visites-db";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const csv = await exportVisitesCsv(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref);
  if (csv === null) return new Response("Introuvable", { status: 404 });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="visites-medicales-${ref}.csv"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

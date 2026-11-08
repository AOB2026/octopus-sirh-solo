import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { exportMasseCsv } from "@/lib/paie-db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const u = new URL(req.url);
  const annee = Number(u.searchParams.get("annee")), mois = Number(u.searchParams.get("mois"));
  const csv = await exportMasseCsv(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, annee, mois);
  if (csv === null) return new Response("Introuvable", { status: 404 });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="masse-salariale-${annee}-${String(mois).padStart(2, "0")}.csv"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
}

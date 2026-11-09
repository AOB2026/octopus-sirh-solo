import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { exporterJournalCsv } from "@/lib/journal-db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const p = new URL(req.url).searchParams;
  const db = await getDb();
  const csv = await exporterJournalCsv(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, {
    categorie: p.get("categorie") || undefined, action: p.get("action") || undefined, utilisateur: Number(p.get("utilisateur")) || undefined, du: p.get("du") || undefined, au: p.get("au") || undefined, q: p.get("q") || undefined,
  });
  if (csv === null) return new Response("Introuvable", { status: 404 });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="journal-activite.csv"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

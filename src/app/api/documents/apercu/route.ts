import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { apercuCourrier } from "@/lib/courriers-db";

export const dynamic = "force-dynamic";

/** Aperçu PDF (non archivé) d'un modèle pour un collaborateur — réservé aux RH. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const p = new URL(req.url).searchParams;
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const pdf = await apercuCourrier(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number(p.get("modele")), Number(p.get("collab")), { date_evenement: p.get("date_evenement") ?? "", lieu: p.get("lieu") ?? "", precision: p.get("precision") ?? "" }, ref);
  if (!pdf) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="apercu.pdf"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

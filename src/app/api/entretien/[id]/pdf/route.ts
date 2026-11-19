import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { pdfEntretien } from "@/lib/entretien-db";

export const dynamic = "force-dynamic";
/** Compte-rendu d'entretien clos (PDF), pour les personnes présentes. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const f = await pdfEntretien(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number((await params).id));
  if (!f) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(f.contenu), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${f.nom}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { apercuContratPdf } from "@/lib/entree-db";

export const dynamic = "force-dynamic";
/** Contrat en PDF (filigrane « projet » tant qu'il n'est pas signé), pour les intervenants du circuit. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const f = await apercuContratPdf(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number((await params).id));
  if (!f) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(f.contenu), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${f.nom}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

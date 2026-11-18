import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { lireJustificatif } from "@/lib/declarations-db";

export const dynamic = "force-dynamic";

/** Justificatif d'une déclaration : l'auteur ou la RH. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Introuvable", { status: 404 });
  const j = await lireJustificatif(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  if (!j) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(j.contenu), { headers: { "Content-Type": j.mime, "Content-Disposition": `attachment; filename="${j.nom.replace(/[^\x20-\x7e]|"/g, "_")}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}

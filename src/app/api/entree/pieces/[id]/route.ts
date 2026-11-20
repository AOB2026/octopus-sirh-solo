import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { lirePieceContrat } from "@/lib/entree-db";

export const dynamic = "force-dynamic";
/** Pièce transmise par un futur salarié : RH uniquement. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const f = await lirePieceContrat(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number((await params).id));
  if (!f) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(f.contenu), { headers: { "Content-Type": f.typeMime, "Content-Disposition": `attachment; filename="${f.nomFichier}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

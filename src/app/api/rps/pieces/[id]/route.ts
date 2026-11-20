import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { lirePieceSignalement } from "@/lib/rps-db";

export const dynamic = "force-dynamic";
/** Pièce jointe d'un signalement confidentiel : RH ou auteur uniquement ; chaque lecture est journalisée (sans détail). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const f = await lirePieceSignalement(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number((await params).id));
  if (!f) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(f.contenu), { headers: { "Content-Type": f.typeMime, "Content-Disposition": `attachment; filename="${encodeURIComponent(f.nomFichier)}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { lireFichierRdv } from "@/lib/rdv-db";

export const dynamic = "force-dynamic";
/** Pièce jointe d'un rendez-vous (organisateur et participants). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; fid: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const { id, fid } = await params;
  const f = await lireFichierRdv(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number(id), Number(fid));
  if (!f) return new Response("Introuvable", { status: 404 });
  const inline = f.typeMime === "application/pdf" || f.typeMime.startsWith("image/");
  return new Response(new Uint8Array(f.contenu), { headers: { "Content-Type": f.typeMime, "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(f.nomFichier)}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

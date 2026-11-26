import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { bulletinExpliquePour } from "@/lib/bulletin-explique-db";

export const dynamic = "force-dynamic";

/** Bulletin expliqué (lot 74) : bulletin au format clarifié + page « Comprendre mon bulletin ». RH ou salarié concerné. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Introuvable", { status: 404 });
  const x = await bulletinExpliquePour(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  if (!x) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(x.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${x.nomFichier.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(x.nomFichier)}`,
      "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    },
  });
}

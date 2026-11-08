import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { lireDocument } from "@/lib/adp-db";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Introuvable", { status: 404 });
  const d = await lireDocument(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  if (!d) return new Response("Introuvable", { status: 404 });
  const nomAscii = d.nomFichier.replace(/[^\x20-\x7e]/g, "_");
  return new Response(new Uint8Array(d.contenu), {
    headers: {
      "Content-Type": d.typeMime,
      "Content-Disposition": `attachment; filename="${nomAscii}"; filename*=UTF-8''${encodeURIComponent(d.nomFichier)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

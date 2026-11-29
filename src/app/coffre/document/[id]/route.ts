import { getDb } from "@/db";
import { documentCoffre } from "@/lib/coffre-db";
import { sessionCoffre } from "@/lib/coffre-session";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const idCompte = await sessionCoffre();
  if (!idCompte) return new Response("Non connecté", { status: 401 });
  const id = Number((await params).id);
  const db = await getDb();
  const d = Number.isInteger(id) ? await documentCoffre(db, idCompte, id) : null;
  if (!d) return new Response("Introuvable", { status: 404 });
  let contenu = new Uint8Array(d.contenu);
  const m = /^document:(\d+)$/.exec(d.source ?? "");
  if (m && d.categorie === "bulletin") {
    // Lot 80 : le bulletin déposé est remis au nouveau modèle (format clarifié), montants inchangés
    const { pdfBulletinNouveauModele } = await import("@/lib/bulletin-explique-db");
    const neuf = await pdfBulletinNouveauModele(db, Number(m[1]), d.nomFichier);
    if (neuf) contenu = new Uint8Array(neuf);
  }
  return new Response(contenu, { headers: { "Content-Type": d.typeMime, "Content-Disposition": `attachment; filename="${d.nomFichier.replace(/[^\x20-\x7e]|"/g, "_")}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}

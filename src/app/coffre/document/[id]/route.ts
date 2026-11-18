import { getDb } from "@/db";
import { documentCoffre } from "@/lib/coffre-db";
import { sessionCoffre } from "@/lib/coffre-session";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const idCompte = await sessionCoffre();
  if (!idCompte) return new Response("Non connecté", { status: 401 });
  const id = Number((await params).id);
  const d = Number.isInteger(id) ? await documentCoffre(await getDb(), idCompte, id) : null;
  if (!d) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(d.contenu), { headers: { "Content-Type": d.typeMime, "Content-Disposition": `attachment; filename="${d.nomFichier.replace(/[^\x20-\x7e]|"/g, "_")}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}

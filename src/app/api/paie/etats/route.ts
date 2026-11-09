import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { produireEtat, TYPES_ETAT, type TypeEtat } from "@/lib/paie-etats-db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const u = new URL(req.url);
  const id = Number(u.searchParams.get("periode")), type = u.searchParams.get("type") as TypeEtat;
  if (!Number.isInteger(id) || !(TYPES_ETAT as readonly string[]).includes(type)) return new Response("Demande invalide", { status: 400 });
  const f = await produireEtat(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id, type);
  if (!f) return new Response("Introuvable", { status: 404 });
  if (f.nom === "erreur.txt") return new Response(String(f.contenu), { status: 422, headers: { "Content-Type": f.type } });
  return new Response(typeof f.contenu === "string" ? f.contenu : Buffer.from(f.contenu), {
    headers: { "Content-Type": f.type, "Content-Disposition": `attachment; filename="${f.nom}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

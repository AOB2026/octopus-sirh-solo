import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference, getEntreprise } from "@/lib/parametres";
import { bilanFormation } from "@/lib/formation-db";
import { genererPdfBilanFormation } from "@/lib/formation-pdf";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const annee = Number(new URL(req.url).searchParams.get("annee")) || Number(ref.slice(0, 4));
  if (annee < 2000 || annee > 2100) return new Response("Année invalide", { status: 400 });
  const b = await bilanFormation(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, annee, ref);
  if (!b) return new Response("Introuvable", { status: 404 });
  const pdf = await genererPdfBilanFormation(b, await getEntreprise(db), ref);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="bilan-formation-${annee}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

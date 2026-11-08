import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDateReference, getEntreprise } from "@/lib/parametres";
import { statsEffectifs } from "@/lib/effectifs-db";
import { genererPdfEffectifs } from "@/lib/effectifs-pdf";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const st = await statsEffectifs(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref);
  if (!st) return new Response("Introuvable", { status: 404 });
  const pdf = await genererPdfEffectifs(st, await getEntreprise(db), ref);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="effectifs-${ref}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

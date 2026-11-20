import { getDb } from "@/db";
import { journalAudit } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { statsEffectifs } from "@/lib/effectifs-db";
import { pptxEffectifs } from "@/lib/pptx-rh";

export const dynamic = "force-dynamic";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
/** Tableau de bord des effectifs en PowerPoint (graphiques modifiables). RH uniquement. */
export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const db = await getDb(), ref = (await getDateReference(db)).date;
  const st = await statsEffectifs(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref);
  if (!st) return new Response("Introuvable", { status: 404 });
  const f = await pptxEffectifs(st, ref);
  await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "effectifs_export_pptx", objet: ref });
  return new Response(new Uint8Array(f), { headers: { "Content-Type": PPTX, "Content-Disposition": `attachment; filename="effectifs-${ref}.pptx"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

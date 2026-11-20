import { getDb } from "@/db";
import { journalAudit } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { tableauDirection } from "@/lib/pilotage-db";
import { pptxDirection } from "@/lib/pptx-rh";

export const dynamic = "force-dynamic";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
/** Tableau de bord direction en PowerPoint, avec les filtres de la page (service, société, établissement, manager). RH uniquement. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const u = new URL(req.url).searchParams, db = await getDb(), ref = (await getDateReference(db)).date;
  const filtre = { service: u.get("service") || undefined, societe: u.get("societe") || undefined, etablissement: u.get("etab") || undefined, manager: Number(u.get("manager")) || undefined };
  const d = await tableauDirection(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref, filtre);
  if (!d) return new Response("Accès refusé", { status: 403 });
  const perimetre = [filtre.service && `service ${filtre.service}`, filtre.societe, filtre.etablissement, filtre.manager && `équipe du manager ${filtre.manager}`].filter(Boolean).join(", ") || "toute l'entreprise";
  const f = await pptxDirection(d, perimetre);
  await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "pilotage_export_pptx", objet: ref });
  return new Response(new Uint8Array(f), { headers: { "Content-Type": PPTX, "Content-Disposition": `attachment; filename="tableau-de-bord-direction-${ref}.pptx"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

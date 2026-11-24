import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, journalAudit } from "@/db/schema";
import { getSession } from "@/lib/session";
import { construireArbre } from "@/lib/organigramme";
import { genererOrganigrammePdf } from "@/lib/organigramme-pdf";
import { organisationDe } from "@/lib/organisation";
import { getEntreprise } from "@/lib/parametres";

export const dynamic = "force-dynamic";
/** GET /api/organigramme?service=&societe= : organigramme en PDF (lot 71), mêmes filtres que la page. Structure visible par tous les connectés. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const db = await getDb(), u = new URL(req.url).searchParams;
  const societe = u.get("societe") ?? "", service = u.get("service") ?? "";
  const tous = await db.select().from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  const services = new Set(tous.map((c) => c.codeService));
  const r = construireArbre(tous.filter((c) => !societe || organisationDe(c).societe === societe).map((c) => ({ id: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste, service: c.codeService, idManager: c.idManager })), services.has(service) ? service : undefined);
  const e = await getEntreprise(db);
  const pdf = await genererOrganigrammePdf(r.racines, `Organigramme - ${e.nom}${service && services.has(service) ? ` - service ${service}` : ""}`, societe || e.nom, new Date());
  await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "organigramme_pdf", objet: service || societe || "tous", detail: {} });
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="organigramme${service ? `-${service}` : ""}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

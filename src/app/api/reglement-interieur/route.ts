import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getEntreprise } from "@/lib/parametres";
import { genererReglementPdf, VERSION_RI } from "@/lib/reglement-interieur";
import { getPdg } from "@/lib/reglement-interieur-db";
import { journalAudit } from "@/db/schema";

export const dynamic = "force-dynamic";

/** Règlement intérieur en PDF (lot 47), avec l'adresse de l'entreprise et la signature électronique simulée du PDG. */
export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const db = await getDb();
  const pdf = await genererReglementPdf(await getEntreprise(db), await getPdg(db), `${s.prenom} ${s.nom}`, new Date());
  await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "ri_telecharge", objet: `RI-${VERSION_RI.numero}`, detail: {} });
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="reglement-interieur-${VERSION_RI.numero}.pdf"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}

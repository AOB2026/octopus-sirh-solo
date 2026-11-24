import { getDb } from "@/db";
import { contratParJeton } from "@/lib/entree-db";
import { genererContratPdf } from "@/lib/entree-pdf";
import { getEntreprise } from "@/lib/parametres";

export const dynamic = "force-dynamic";
/** Lot 69 : le contrat à signer, en PDF, pour le futur salarié (lien de signature valide uniquement). */
export async function GET(_: Request, { params }: { params: Promise<{ jeton: string }> }) {
  const db = await getDb();
  const x = await contratParJeton(db, (await params).jeton);
  if (!x || !["attente_salarie", "signe", "profil_cree"].includes(x.c.statut) || (x.c.statut === "attente_salarie" && (!x.c.jetonExpire || x.c.jetonExpire < new Date()))) return new Response("Lien invalide ou expiré", { status: 404 });
  const pdf = await genererContratPdf(x.c, x.p, await getEntreprise(db), x.c.statut === "attente_salarie");
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="contrat-de-travail.pdf"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

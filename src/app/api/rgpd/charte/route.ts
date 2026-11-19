import { getDb } from "@/db";
import { getEntreprise } from "@/lib/parametres";
import { getPdg } from "@/lib/reglement-interieur-db";
import { genererChartePdf } from "@/lib/rgpd-db";
import { VERSION_CHARTE } from "@/lib/rgpd";

export const dynamic = "force-dynamic";
/** Charte RGPD vierge (non signée), consultable par tous. L'exemplaire signé est dans le dossier du salarié. */
export async function GET() {
  const db = await getDb();
  const pdf = await genererChartePdf(await getEntreprise(db), await getPdg(db), null);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="charte-rgpd-${VERSION_CHARTE.numero}.pdf"`, "X-Content-Type-Options": "nosniff" } });
}

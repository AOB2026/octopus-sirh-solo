import Link from "next/link";
import { getDb } from "@/db";
import { getEntreprise } from "@/lib/parametres";
import { getPdg } from "@/lib/reglement-interieur-db";
import { DPO } from "@/lib/rgpd";
import { BandeauRgpd } from "@/components/bandeau-rgpd";
import { EnteteCharte, LiensReglementation, Registre, TexteCharte } from "@/components/charte-texte";

export const dynamic = "force-dynamic";

/** Version publique (sans connexion) de la page RGPD. */
export default async function Confidentialite() {
  const db = await getDb();
  const [e, pdg] = await Promise.all([getEntreprise(db), getPdg(db)]);
  return (
    <main className="etroit page-publique">
      <p><Link href="/login">← Connexion</Link></p>
      <h1>Protection des données personnelles</h1>
      <section id="charte"><h2>Charte de protection des données personnelles</h2><EnteteCharte e={e} pdg={pdg} /><p>Connectez-vous pour signer la charte et télécharger vos données.</p><TexteCharte e={e} /></section>
      <section id="droits"><h2>Vos droits</h2><p>Accès, rectification, effacement, limitation, opposition, portabilité : écrivez au DPO (<a href={`mailto:${DPO.email}`}>{DPO.email}</a>) ou, une fois connecté, utilisez la page RGPD du portail. Vous pouvez aussi saisir la CNIL.</p></section>
      <section><h2>Registre des traitements</h2><Registre /></section>
      <section><h2>Réglementation</h2><LiensReglementation /></section>
      <BandeauRgpd connecte={false} />
    </main>
  );
}

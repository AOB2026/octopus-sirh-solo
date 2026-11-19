import Link from "next/link";
import { DPO, LIENS_RGPD } from "@/lib/rgpd";

/** Bandeau RGPD fixe en bas d'écran (lot 56), visible sur toutes les pages, sans défilement. */
export function BandeauRgpd({ connecte = true }: { connecte?: boolean }) {
  return (
    <footer className="bandeau-rgpd" aria-label="Protection des données personnelles">
      <Link href={connecte ? "/rgpd" : "/confidentialite"} className="lien-rgpd"><span aria-hidden="true">🔒</span> RGPD</Link>
      <span className="sep" aria-hidden="true">·</span>
      <Link href={connecte ? "/rgpd#charte" : "/confidentialite#charte"}>Charte des données</Link>
      <span className="sep masque-mobile" aria-hidden="true">·</span>
      <Link href={connecte ? "/rgpd#droits" : "/confidentialite#droits"} className="masque-mobile">Mes droits</Link>
      <span className="sep" aria-hidden="true">·</span>
      <a href={LIENS_RGPD[0].url} target="_blank" rel="noopener noreferrer">Règlement (UE) 2016/679 ↗</a>
      <span className="sep masque-mobile" aria-hidden="true">·</span>
      <a href={LIENS_RGPD[2].url} target="_blank" rel="noopener noreferrer" className="masque-mobile">CNIL ↗</a>
      <span className="sep masque-mobile" aria-hidden="true">·</span>
      <a href={`mailto:${DPO.email}`} className="masque-mobile">Contact DPO</a>
    </footer>
  );
}

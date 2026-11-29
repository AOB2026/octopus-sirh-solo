import { BandeauRgpd } from "@/components/bandeau-rgpd";
import { getSession } from "@/lib/session";
export const metadata = { title: "Coffre-fort numérique" };
export const dynamic = "force-dynamic";
/** Mise en page propre au coffre-fort : service distinct du SIRH (pas de menu). Lien de retour au portail si une session SIRH est ouverte (lot 80). */
export default async function MiseEnPageCoffre({ children }: { children: React.ReactNode }) {
  const sirh = await getSession().catch(() => null);
  return (
    <div className="coffre">
      <header className="coffre-entete">
        <span className="coffre-logo" aria-hidden="true">🔒</span> <strong>Coffre-fort numérique</strong> <small>service de démonstration, distinct du SIRH Octopus</small>
        {sirh && <a className="bouton secondaire coffre-retour" href="/accueil">← Retour au SIRH Octopus</a>}
      </header>
      {children}
      <BandeauRgpd connecte={false} />
    </div>
  );
}

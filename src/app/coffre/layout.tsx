import { BandeauRgpd } from "@/components/bandeau-rgpd";
export const metadata = { title: "Coffre-fort numérique" };
/** Mise en page propre au coffre-fort : service distinct du SIRH (pas de menu, pas de session SIRH). */
export default function MiseEnPageCoffre({ children }: { children: React.ReactNode }) {
  return (
    <div className="coffre">
      <header className="coffre-entete"><span className="coffre-logo" aria-hidden="true">🔒</span> <strong>Coffre-fort numérique</strong> <small>service de démonstration, distinct du SIRH Octopus</small></header>
      {children}
      <BandeauRgpd connecte={false} />
    </div>
  );
}

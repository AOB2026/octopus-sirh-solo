import { OFFRES_CE, CATEGORIES_CE, type CategorieCe } from "@/lib/ce";
import { exigerSession } from "@/lib/session";
import { frDate } from "@/lib/gta";

export const dynamic = "force-dynamic";

/** Offres du CSE (lot 45) : catalogue fictif de démonstration. */
export default async function OffresCe() {
  await exigerSession();
  const cats = Object.keys(CATEGORIES_CE) as CategorieCe[];
  return (
    <main>
      <h1>Offres du CSE</h1>
      <p className="sous-titre">Tarifs réservés aux salariés. Catalogue fictif de démonstration : en production, il viendrait de la plateforme du CSE.</p>
      {cats.map((k) => (
        <section key={k} aria-labelledby={`cat-${k}`}>
          <h2 id={`cat-${k}`}>{CATEGORIES_CE[k]}</h2>
          <div className="offres-ce">
            {OFFRES_CE.filter((o) => o.categorie === k).map((o) => (
              <article key={o.id} id={o.id} className="carte">
                <h3>{o.titre}</h3>
                <p className="sous-titre">{o.partenaire}</p>
                <p><strong>{o.prixCe.toLocaleString("fr-FR")} €</strong> au lieu de <s>{o.prixPublic.toLocaleString("fr-FR")} €</s> (−{Math.round(100 - (o.prixCe / o.prixPublic) * 100)} %)</p>
                <p>{o.description}</p>
                <p className="discret">Valable jusqu&apos;au {frDate(o.validite)}. Commande auprès du CSE.</p>
              </article>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

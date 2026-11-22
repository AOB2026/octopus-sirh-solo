import Link from "next/link";
import { mesRapports } from "@/lib/reporting-db";
import { COLONNE, type Definition } from "@/lib/reporting";
import { OngletsReporting } from "./onglets";
import { supprimerAction } from "./actions";
import { contexte, un, type SP } from "./common";

export const dynamic = "force-dynamic";
const resume = (d: Definition) => d.colonnes.map((c) => COLONNE.get(c)?.libelle).filter(Boolean).slice(0, 5).join(", ") + (d.colonnes.length > 5 ? ` + ${d.colonnes.length - 5}` : "");

export default async function Reporting({ searchParams }: { searchParams: SP }) {
  const [sp, c] = await Promise.all([searchParams, contexte()]);
  const { miens, partages } = await mesRapports(c.db, c.a);
  const date = (d: Date | null) => (d ? d.toLocaleDateString("fr-FR") : "—");
  return (
    <main>
      <h1>Reporting</h1>
      <p className="sous-titre">Rapports personnalisés sur les salariés{c.rh ? "" : " de votre équipe"}.</p>
      <OngletsReporting actif="mes" />
      {un(sp.ok) === "supprime" && <p className="succes" role="status">Rapport supprimé.</p>}
      <section aria-labelledby="t-miens">
        <h2 id="t-miens">Mes rapports ({miens.length})</h2>
        {!miens.length ? <p className="info">Aucun rapport enregistré. <Link href="/reporting/nouveau">Créer un nouveau rapport</Link></p> : (
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Mes rapports"><table className="large">
            <thead><tr><th>Titre</th><th>Colonnes</th><th>Partage</th><th>Modifié le</th><th>Dernier export</th><th>Actions</th></tr></thead>
            <tbody>{miens.map((r) => (
              <tr key={r.id}><td><Link href={`/reporting/${r.id}`}>{r.titre}</Link>{r.description && <><br /><small>{r.description}</small></>}</td><td><small>{resume(r.definition as Definition)}</small></td>
                <td>{r.partageUtilisateurs.length + r.partageServices.length ? `${r.partageUtilisateurs.length} personne(s), ${r.partageServices.length} service(s)` : "Privé"}</td>
                <td>{date(r.modifieLe)}</td><td>{date(r.derniereGeneration)}</td>
                <td className="actions-ligne"><Link className="bouton" href={`/reporting/${r.id}`}>Régénérer</Link> <Link className="bouton secondaire" href={`/reporting/nouveau?depuis=${r.id}`}>Dupliquer</Link>
                  <form action={supprimerAction} className="en-ligne"><input type="hidden" name="id" value={r.id} /><button type="submit" className="bouton-corbeille" aria-label={`Supprimer le rapport ${r.titre}`} title="Supprimer le rapport">🗑</button></form></td></tr>))}</tbody>
          </table></div>
        )}
      </section>
      <section aria-labelledby="t-part">
        <h2 id="t-part">Partagés avec moi ({partages.length})</h2>
        {!partages.length ? <p className="info">Aucun rapport partagé avec vous.</p> : (
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Rapports partagés avec moi"><table className="large">
            <thead><tr><th>Titre</th><th>Auteur</th><th>Colonnes</th><th>Modifié le</th><th>Actions</th></tr></thead>
            <tbody>{partages.map((r) => (
              <tr key={r.id}><td><Link href={`/reporting/${r.id}`}>{r.titre}</Link></td><td>{r.proprietaire}</td><td><small>{resume(r.definition as Definition)}</small></td><td>{date(r.modifieLe)}</td>
                <td className="actions-ligne"><Link className="bouton" href={`/reporting/${r.id}`}>Régénérer</Link> <Link className="bouton secondaire" href={`/reporting/nouveau?depuis=${r.id}`}>Dupliquer</Link></td></tr>))}</tbody>
          </table></div>
        )}
      </section>
    </main>
  );
}

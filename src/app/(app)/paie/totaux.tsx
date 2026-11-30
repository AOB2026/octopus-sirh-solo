import type { Egalite, TotauxPaie } from "@/lib/paie-cycle";

const eur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export { eur };

/** Totaux de la période (agrégats communs, calculés une seule fois depuis les résultats du moteur). */
export function TotauxPeriode({ t, titre = "Totaux de la période" }: { t: TotauxPaie; titre?: string }) {
  const c: [string, number][] = [["Effectif", t.effectif], ["Brut", t.brut], ["Cotisations salariales", t.cotisationsSalariales], ["Net social", t.netSocial], ["Prélèvement à la source", t.pas], ["Net payé", t.netAPayer], ["Cotisations patronales", t.cotisationsPatronales], ["Coût employeur", t.coutEmployeur]];
  return (
    <section aria-label={titre} className="totaux-cycle">
      {c.map(([l, v]) => <div key={l} className="kpi"><span>{l}</span><strong>{l === "Effectif" ? v : eur(v)}</strong></div>)}
    </section>
  );
}

/** Contrôle de cohérence entre écrans : Σ bulletins = contrôles = DSN = comptabilité. */
export function TableEgalites({ eg }: { eg: Egalite[] }) {
  return (
    <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Cohérence des montants entre les étapes">
      <table className="egalites">
        <thead><tr><th>Montant</th>{eg[0].valeurs.map((v) => <th key={v.source}>{v.source}</th>)}<th>Cohérence</th></tr></thead>
        <tbody>{eg.map((e) => (
          <tr key={e.libelle}><th scope="row">{e.libelle}</th>{e.valeurs.map((v) => <td key={v.source} className="nombre">{v.montant === null ? <span className="sous-titre">pas encore produit</span> : eur(v.montant)}</td>)}
            <td>{e.ok ? <span className="badge vert">✓ égal</span> : <span className="badge rouge">✗ écart</span>}</td></tr>))}</tbody>
      </table>
    </div>
  );
}

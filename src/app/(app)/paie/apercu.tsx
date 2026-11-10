import type { ResultatReg } from "@/lib/paie-reglementaire";
import type { Controle } from "@/lib/paie-reg-db";

export const eur = (v: unknown) => Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nb = (v: number | null) => (v === null ? "" : Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 4 }));

export function Controles({ controles }: { controles: Controle[] }) {
  if (controles.length === 0) return <p className="succes" role="status">Aucune anomalie détectée sur ce bulletin.</p>;
  return (
    <ul className="liste-controles">
      {controles.map((c, i) => <li key={i}><span className={`badge ${c.niveau === "erreur" ? "rouge" : "orange"}`}>{c.niveau === "erreur" ? "Bloquant" : "À vérifier"}</span> {c.message}</li>)}
    </ul>
  );
}

/** Aperçu lisible du bulletin calculé (même contenu que le PDF). */
export function ApercuBulletin({ r }: { r: ResultatReg }) {
  const t = r.totaux;
  const groupes = [...new Set(r.cotisations.map((c) => c.risque))];
  return (
    <div className="apercu-bulletin">
      <h3>Rémunération</h3>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Rémunération (défilement horizontal possible)">
        <table>
          <thead><tr><th>Libellé</th><th>Quantité / base</th><th>Taux</th><th>Montant</th></tr></thead>
          <tbody>
            {r.remuneration.map((l, i) => <tr key={i}><td>{l.libelle}</td><td>{nb(l.quantite)}</td><td>{nb(l.taux)}</td><td>{eur(l.montant)}</td></tr>)}
            <tr><th scope="row" colSpan={3}>Salaire brut</th><th>{eur(t.brut)}</th></tr>
          </tbody>
        </table>
      </div>
      <h3>Cotisations et contributions</h3>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Cotisations (défilement horizontal possible)">
        <table>
          <thead><tr><th>Cotisation</th><th>Base</th><th>Taux sal.</th><th>Part salariale</th><th>Taux pat.</th><th>Part patronale</th></tr></thead>
          <tbody>
            {groupes.map((g) => (
              <>
                <tr key={`g-${g}`}><th scope="rowgroup" colSpan={6}>{g}</th></tr>
                {r.cotisations.filter((c) => c.risque === g).map((c) => (
                  <tr key={c.code}><td>{c.libelle}</td><td>{eur(c.baseSal || c.basePat)}</td><td>{c.tauxSal ? nb(c.tauxSal) : ""}</td><td>{c.montantSal ? eur(c.montantSal) : ""}</td><td>{c.tauxPat ? nb(c.tauxPat) : ""}</td><td>{c.montantPat ? eur(c.montantPat) : ""}</td></tr>
                ))}
              </>
            ))}
            {t.reductionHsSalariale > 0 && <tr><td>Réduction de cotisations salariales sur heures supplémentaires</td><td></td><td></td><td>-{eur(t.reductionHsSalariale)}</td><td></td><td></td></tr>}
            {t.reductionRgdu !== 0 && <tr><td>{t.reductionRgdu < 0 ? "Régularisation de la réduction générale (reprise)" : "Réduction générale dégressive unique"} (coef. {nb(t.coefficientRgdu)})</td><td></td><td></td><td></td><td></td><td>{t.reductionRgdu > 0 ? "-" : "+"}{eur(Math.abs(t.reductionRgdu))}</td></tr>}
            {t.deductionHsPatronale > 0 && <tr><td>Déduction forfaitaire patronale sur heures supplémentaires</td><td></td><td></td><td></td><td></td><td>-{eur(t.deductionHsPatronale)}</td></tr>}
            <tr><th scope="row" colSpan={3}>Total</th><th>{eur(t.cotisationsSalariales)}</th><td></td><th>{eur(t.cotisationsPatronales)}</th></tr>
          </tbody>
        </table>
      </div>
      <h3>Du brut au net</h3>
      <dl className="synthese">
        <div><dt>Salaire brut</dt><dd>{eur(t.brut)}</dd></div>
        <div><dt>Cotisations salariales</dt><dd>-{eur(t.cotisationsSalariales)}</dd></div>
        {r.netLignes.filter((l) => l.moment === "avant_impot").map((l, i) => <div key={i}><dt>{l.libelle}</dt><dd>{l.montant < 0 ? "-" : "+"}{eur(Math.abs(l.montant))}</dd></div>)}
        <div><dt><strong>Net avant impôt</strong></dt><dd><strong>{eur(t.netAvantImpot)}</strong></dd></div>
        <div><dt>Prélèvement à la source ({nb(t.tauxPas)} %, base {eur(t.netImposable)})</dt><dd>-{eur(t.pas)}</dd></div>
        {r.netLignes.filter((l) => l.moment === "apres_impot").map((l, i) => <div key={i}><dt>{l.libelle}</dt><dd>{l.montant < 0 ? "-" : "+"}{eur(Math.abs(l.montant))}</dd></div>)}
        <div className="total"><dt><strong>Net à payer</strong></dt><dd><strong>{eur(t.netAPayer)} €</strong></dd></div>
        <div><dt>Net imposable</dt><dd>{eur(t.netImposable)}</dd></div>
        <div><dt>Montant net social</dt><dd>{eur(t.netSocial)}</dd></div>
        <div><dt>Coût total employeur</dt><dd>{eur(t.coutEmployeur)}</dd></div>
        {(r.compteurs.cpAcquis ?? 0) > 0 && <div><dt>Congés acquis ce mois</dt><dd>{nb(r.compteurs.cpAcquis ?? 0)} j de congés payés{(r.compteurs.rttAcquis ?? 0) > 0 ? ` · ${nb(r.compteurs.rttAcquis ?? 0)} j de RTT` : ""}</dd></div>}
      </dl>
    </div>
  );
}

import { COULEUR, type CalendrierPaie } from "@/lib/calendrier-paie";
import { libelleMois } from "@/lib/paie";

/** Calendrier mensuel du bulletin : codes courts, couleurs accessibles (le code est toujours écrit), infobulle, légende. */
export function CalendrierBulletin({ cal, toujours = false }: { cal: CalendrierPaie; toujours?: boolean }) {
  if (!cal.affiche && !toujours) return <p className="sous-titre">Calendrier masqué sur le bulletin (paramétrage{cal.aAbsence ? "" : " : aucune absence ce mois-ci"}).</p>;
  return (
    <figure className="calendrier-bulletin">
      <figcaption>Calendrier de {libelleMois(cal.annee, cal.mois)}</figcaption>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Calendrier du mois (défilement horizontal possible)">
        <table className="cal-bulletin">
          <thead>
            <tr>{cal.jours.map((j) => <th key={j.date} scope="col"><span className="cal-num">{j.jour}</span><span className="cal-lettre">{j.lettre}</span></th>)}</tr>
          </thead>
          <tbody>
            <tr>{cal.jours.map((j) => (
              <td key={j.date} title={`${j.jour}/${String(cal.mois).padStart(2, "0")} : ${j.libelle}`} style={j.demi ? { background: `linear-gradient(${COULEUR[j.demi.matin]} 50%, ${COULEUR[j.demi.apresMidi]} 50%)` } : { background: COULEUR[j.code] }}>
                {j.demi ? <><span className="cal-demi">{j.demi.matin}</span><span className="cal-demi">{j.demi.apresMidi}</span></> : <>{j.code}{j.heuresAbsence ? <sup>*</sup> : null}</>}
                <span className="sr-only"> : {j.libelle}</span>
              </td>
            ))}</tr>
          </tbody>
        </table>
      </div>
      <p className="cal-legende">
        {cal.legende.map((l) => <span key={l.code}><span className="cal-pastille" style={{ background: COULEUR[l.code] }}>{l.code}</span> {l.libelle}</span>)}
        {cal.jours.some((j) => j.heuresAbsence) && <span>* absence de quelques heures</span>}
        {cal.jours.some((j) => j.demi) && <span>case partagée : matin en haut, après-midi en bas</span>}
      </p>
    </figure>
  );
}

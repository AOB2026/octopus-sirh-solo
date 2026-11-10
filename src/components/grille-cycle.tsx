import { JOURS_COURTS, fmtHeures, heuresJour, heuresSemaine, type Semaine } from "@/lib/cycles";

/** Tableau lisible d'un cycle : une ligne par semaine type, une colonne par jour. */
export function GrilleCycle({ semaines, titre, semaineCourante }: { semaines: Semaine[]; titre: string; semaineCourante?: number }) {
  return (
    <div className="tableau-defilant" tabIndex={0} role="region" aria-label={`${titre} (défilement horizontal possible)`}>
      <table className="grille-cycle">
        <thead><tr><th>Semaine</th>{JOURS_COURTS.map((j) => <th key={j}>{j}</th>)}<th>Total</th></tr></thead>
        <tbody>
          {semaines.map((s, i) => (
            <tr key={i}>
              <th scope="row">{semaines.length > 1 ? `Semaine ${i + 1}` : "Chaque semaine"}{semaineCourante === i && semaines.length > 1 ? <> <span className="badge bleu">en cours</span></> : null}</th>
              {s.map((p, j) => <td key={j} className={p ? "" : "repos"}>{p ? <>{p.debut}–{p.fin}<br /><span className="sous-titre">{fmtHeures(heuresJour(p))}{p.pause ? ` · pause ${p.pause} min` : ""}</span></> : "Repos"}</td>)}
              <td><strong>{fmtHeures(heuresSemaine(s))}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

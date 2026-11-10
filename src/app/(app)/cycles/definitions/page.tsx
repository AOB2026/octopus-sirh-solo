import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { listerCycles } from "@/lib/cycles-db";
import { JOURS, fmtHeures, verifierCycle } from "@/lib/cycles";
import { GrilleCycle } from "@/components/grille-cycle";
import { FormulaireAction } from "@/components/formulaire-action";
import { activerCycleAction, creerCycleAction } from "../../cycles-actions";

export const dynamic = "force-dynamic";

export default async function Definitions() {
  await exigerRole("RH_ADMIN");
  const cycles = await listerCycles(await getDb());
  return (
    <main>
      <p><Link href="/cycles">← Cycles horaires</Link></p>
      <h1>Définition des cycles</h1>
      <p className="sous-titre">Chaque cycle est contrôlé à la création : 10 h de travail par jour au plus, 48 h par semaine et 44 h en moyenne, 11 h de repos entre deux journées, pause de 20 minutes au-delà de 6 h, jamais plus de 6 jours de suite. Un cycle déjà attribué ne peut plus changer d'horaires : l'historique des salariés reste exact.</p>
      {cycles.map((c) => {
        const alertes = verifierCycle(c).alertes;
        return (
          <section key={c.id} className="carte">
            <h2>{c.libelle} <span className="badge bleu">{c.code}</span> {!c.actif && <span className="badge gris">Désactivé</span>}</h2>
            <p className="sous-titre">{c.description} {fmtHeures(c.heures)} par semaine en moyenne · {c.affectes} salarié{c.affectes > 1 ? "s" : ""} actuellement sur ce cycle.</p>
            <GrilleCycle semaines={c.semaines} titre={`Cycle ${c.code}`} />
            {alertes.length > 0 && <ul className="liste-controles">{alertes.map((x, i) => <li key={i}><span className="badge orange">À savoir</span> {x}</li>)}</ul>}
            <FormulaireAction action={activerCycleAction} bouton={c.actif ? "Désactiver (ne plus proposer)" : "Réactiver"} secondaire className="formulaire-ligne">
              <input type="hidden" name="idCycle" value={c.id} /><input type="hidden" name="actif" value={c.actif ? "0" : "1"} />
            </FormulaireAction>
          </section>
        );
      })}
      <h2>Nouveau cycle</h2>
      <FormulaireAction action={creerCycleAction} bouton="Contrôler et créer le cycle" className="carte formulaire saisie-cycle">
        <div className="deux-colonnes">
          <label>Code (exemple : SOIR-35)<input name="code" maxLength={20} required /></label>
          <label>Libellé<input name="libelle" maxLength={80} required /></label>
          <label>Description<input name="description" maxLength={300} /></label>
          <label>Nombre de semaines du cycle<select name="nbSemaines" defaultValue="1"><option value="1">1 semaine</option><option value="2">2 semaines</option><option value="3">3 semaines</option><option value="4">4 semaines</option></select></label>
        </div>
        <p className="sous-titre">Laissez un jour vide pour un repos. Une fin avant le début signifie un poste de nuit (21:00 → 04:30). Les semaines au-delà du nombre choisi sont ignorées.</p>
        {[0, 1, 2, 3].map((s) => (
          <details key={s} open={s === 0}>
            <summary>Semaine {s + 1}</summary>
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label={`Saisie de la semaine ${s + 1} (défilement horizontal possible)`}>
              <table>
                <thead><tr><th>Jour</th><th>Début</th><th>Fin</th><th>Pause (min)</th></tr></thead>
                <tbody>
                  {JOURS.map((j, i) => (
                    <tr key={j}><th scope="row">{j}</th>
                      <td><input type="time" name={`d_${s}_${i}`} aria-label={`Début ${j} semaine ${s + 1}`} /></td>
                      <td><input type="time" name={`f_${s}_${i}`} aria-label={`Fin ${j} semaine ${s + 1}`} /></td>
                      <td><input type="number" name={`p_${s}_${i}`} min={0} max={240} aria-label={`Pause ${j} semaine ${s + 1}`} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </FormulaireAction>
    </main>
  );
}

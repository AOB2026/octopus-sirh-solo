"use client";
import { useState } from "react";
import { importerGtaComplet, importerVariablesAction, validerComplet } from "../../paie-reg-actions";
import { FormulaireAction } from "@/components/formulaire-action";

export function ActionsPeriodeComplete({ idPeriode, bloquants }: { idPeriode: number; bloquants: number }) {
  const [confirmer, setConfirmer] = useState(false);
  return (
    <div className="grille">
      <FormulaireAction action={importerGtaComplet} bouton="Importer depuis la GTA" secondaire>
        <h3>Absences (GTA)</h3>
        <p className="sous-titre">Importe les absences non rémunérées et les arrêts maladie validés du mois (jours de carence et jours indemnisés calculés). Remplace les valeurs saisies pour les personnes concernées.</p>
        <input type="hidden" name="idPeriode" value={idPeriode} />
      </FormulaireAction>
      <div className="carte formulaire">
        <h3>Variables de temps (GTA Distribution)</h3>
        <p className="sous-titre">Import manuel des heures supplémentaires et complémentaires, majorations de nuit, du dimanche et des jours fériés, primes et indemnités de la période GTA clôturée. Prévisualisation et rapprochement avant confirmation ; rien n&apos;est importé automatiquement.</p>
        <a className="btn secondaire" href={`/paie/${idPeriode}/gta`}>Prévisualiser l&apos;import GTA</a>
      </div>
      <FormulaireAction action={importerVariablesAction} bouton="Importer le fichier" secondaire>
        <h3>Import en masse</h3>
        <p className="sous-titre">Heures supplémentaires, absences, primes et frais de tous les salariés en un seul fichier. <a href={`/api/paie/modele-variables?periode=${idPeriode}`}>Télécharger le modèle (CSV)</a>, le remplir dans un tableur, puis l'importer. Une cellule vide ne change rien ; à la moindre anomalie, rien n'est importé.</p>
        <input type="hidden" name="idPeriode" value={idPeriode} />
        <label>Fichier rempli<input type="file" name="fichier" accept=".csv,text/csv" required /></label>
      </FormulaireAction>
      <FormulaireAction action={validerComplet} bouton="Confirmer la validation" afficherBouton={confirmer}>
        <h3>Valider la période</h3>
        <p className="sous-titre">Calcule tous les bulletins, les archive (PDF) dans les dossiers et fige les cumuls annuels. {bloquants > 0 ? `${bloquants} anomalie${bloquants > 1 ? "s" : ""} bloquante${bloquants > 1 ? "s" : ""} à corriger avant validation.` : "Aucune anomalie bloquante."}</p>
        <input type="hidden" name="idPeriode" value={idPeriode} />
        {!confirmer && <button type="button" onClick={() => setConfirmer(true)} disabled={bloquants > 0}>Je veux valider…</button>}
        {confirmer && <p className="sous-titre" role="status">Après validation, les saisies ne sont plus modifiables. Cliquez sur « Confirmer la validation ».</p>}
      </FormulaireAction>
    </div>
  );
}

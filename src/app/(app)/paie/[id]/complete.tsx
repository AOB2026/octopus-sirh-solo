"use client";
import { useState } from "react";
import { importerGtaComplet, validerComplet } from "../../paie-reg-actions";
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

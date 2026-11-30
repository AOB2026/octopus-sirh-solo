"use client";
import { useActionState } from "react";
import { useSoumission } from "@/components/soumission";
import { sortie, type Etat } from "./actions";
import { MOTIFS_SORTIE, motifsCompatibles } from "@/lib/pilotage";

const vide: Etat = {};

export function FormulaireSortie({ id, sortieDeclaree, typeContrat }: { id: number; sortieDeclaree: boolean; typeContrat?: string }) {
  const motifs = typeContrat ? motifsCompatibles(typeContrat) : [...MOTIFS_SORTIE];
  const [e, action, enCours] = useActionState<Etat, FormData>(sortie, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire carte">
      <input type="hidden" name="id" value={id} />
      {!sortieDeclaree && (
        <div className="deux-colonnes">
          <label>Date de sortie<input type="date" name="dateSortie" required /></label>
          <label>Motif<select name="motif">{motifs.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
        </div>
      )}
      {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
      {e.ok && <p className="succes" role="status">{e.ok}</p>}
      <div className="boutons">
        {sortieDeclaree
          ? <button type="submit" name="action" value="annuler" className="secondaire" disabled={enCours}>Annuler la sortie</button>
          : <button type="submit" name="action" value="declarer" className="danger" disabled={enCours}>Déclarer la sortie</button>}
      </div>
    </form>
  );
}

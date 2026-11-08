"use client";
import { useActionState } from "react";
import { changerDateReference, type Etat } from "../gta-actions";

export function FormulaireReglages({ dateActuelle, simulee }: { dateActuelle: string; simulee: boolean }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(changerDateReference, {});
  return (
    <form action={action} className="carte formulaire">
      <label>Date de référence
        <input type="date" name="date" defaultValue={dateActuelle} />
      </label>
      <p className="sous-titre">{simulee ? "Une date simulée est active." : "La date du jour est utilisée."}</p>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      <div className="boutons">
        <button type="submit" name="action" value="enregistrer" disabled={enCours}>Enregistrer</button>
        <button type="submit" name="action" value="reinitialiser" className="secondaire" disabled={enCours}>Revenir à la date du jour</button>
      </div>
    </form>
  );
}

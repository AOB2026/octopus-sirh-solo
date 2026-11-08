"use client";
import { useActionState } from "react";
import { changer, type EtatCompte } from "./actions";

export function FormulaireMotDePasse() {
  const [e, action, enCours] = useActionState<EtatCompte, FormData>(changer, {});
  return (
    <form action={action} className="carte formulaire">
      <label>Mot de passe actuel<input type="password" name="actuel" autoComplete="current-password" required /></label>
      <label>Nouveau mot de passe (10 caractères minimum, lettres et chiffres)<input type="password" name="nouveau" autoComplete="new-password" required minLength={10} /></label>
      <label>Confirmation<input type="password" name="confirmation" autoComplete="new-password" required /></label>
      {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
      {e.ok && <p className="succes" role="status">{e.ok}</p>}
      <button type="submit" disabled={enCours}>Changer le mot de passe</button>
    </form>
  );
}

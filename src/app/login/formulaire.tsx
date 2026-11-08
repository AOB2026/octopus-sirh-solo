"use client";
import { useActionState } from "react";
import { connexion, type EtatConnexion } from "../actions";

export function FormulaireConnexion() {
  const [etat, action, enCours] = useActionState<EtatConnexion, FormData>(connexion, {});
  return (
    <form action={action} className="carte formulaire">
      <label>Adresse e-mail
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label>Mot de passe
        <input name="motDePasse" type="password" autoComplete="current-password" required />
      </label>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      <button type="submit" disabled={enCours}>{enCours ? "Connexion…" : "Se connecter"}</button>
    </form>
  );
}

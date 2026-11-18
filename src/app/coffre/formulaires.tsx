"use client";
import { useActionState } from "react";
import { activerCoffreAction, connexionCoffreAction } from "./actions";

export function ConnexionCoffre() {
  const [e, action, enCours] = useActionState(connexionCoffreAction, {});
  return (
    <form action={action} className="carte formulaire">
      <label>E-mail personnel<input type="email" name="email" required autoComplete="username" /></label>
      <label>Mot de passe<input type="password" name="motDePasse" required autoComplete="current-password" /></label>
      {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
      <button type="submit" disabled={enCours}>Se connecter</button>
    </form>
  );
}
export function ActivationCoffre({ jeton, email }: { jeton: string; email: string }) {
  const [e, action, enCours] = useActionState(activerCoffreAction, {});
  return (
    <form action={action} className="carte formulaire">
      <input type="hidden" name="jeton" value={jeton} />
      <input type="email" name="email" value={email} readOnly hidden autoComplete="username" />
      <label>Choisissez un mot de passe (12 caractères, lettres et chiffres)<input type="password" name="motDePasse" required minLength={12} autoComplete="new-password" /></label>
      <label>Confirmation<input type="password" name="confirmation" required minLength={12} autoComplete="new-password" /></label>
      {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
      <button type="submit" disabled={enCours}>Activer mon coffre-fort</button>
    </form>
  );
}

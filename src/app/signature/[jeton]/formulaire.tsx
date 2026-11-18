"use client";
import { useActionState } from "react";
import { signerAction } from "./actions";

export function FormulaireSignature({ jeton }: { jeton: string }) {
  const [e, action, enCours] = useActionState(signerAction, {});
  if (e.ok) return <p className="succes" role="status">{e.ok}</p>;
  return (
    <form action={action} className="carte formulaire">
      <input type="hidden" name="jeton" value={jeton} />
      <label>Saisissez vos prénom et nom pour signer<input name="nom" required autoComplete="name" /></label>
      <label className="case"><input type="checkbox" name="accepte" required /> J&apos;ai lu le contrat et je l&apos;accepte (« lu et approuvé »).</label>
      {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
      <button type="submit" disabled={enCours}>Signer électroniquement</button>
    </form>
  );
}

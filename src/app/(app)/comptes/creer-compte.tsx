"use client";
import { useActionState } from "react";
import { creerCompteAction, type EtatCompteAdmin } from "./actions";

export function CreerCompte({ id, nom }: { id: number; nom: string }) {
  const [e, action, enCours] = useActionState<EtatCompteAdmin, FormData>(creerCompteAction, {});
  return (
    <form action={action} className="creer-compte">
      <input type="hidden" name="id" value={id} />
      {!e.motDePasse && <button type="submit" className="petit" disabled={enCours} aria-label={`Créer le compte de ${nom}`}>Créer le compte</button>}
      {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
      {e.ok && <p className="succes" role="status">{e.ok}</p>}
      {e.motDePasse && <output className="mot-de-passe-provisoire">{e.motDePasse}</output>}
    </form>
  );
}

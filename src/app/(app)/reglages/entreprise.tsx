"use client";
import { useActionState } from "react";
import { changerEntreprise } from "../adp-actions";
import type { Etat } from "../gta-actions";
import type { Entreprise } from "@/lib/parametres";

export function FormulaireEntreprise({ e }: { e: Entreprise }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(changerEntreprise, {});
  return (
    <form action={action} className="carte formulaire">
      <label>Nom de l'entreprise<input name="nom" defaultValue={e.nom} maxLength={200} /></label>
      <label>Adresse<input name="adresse" defaultValue={e.adresse} maxLength={200} /></label>
      <label>Signataire<input name="signataire" defaultValue={e.signataire} maxLength={200} /></label>
      <label>Fonction du signataire<input name="fonctionSignataire" defaultValue={e.fonctionSignataire} maxLength={200} /></label>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      <button type="submit" disabled={enCours}>Enregistrer</button>
    </form>
  );
}

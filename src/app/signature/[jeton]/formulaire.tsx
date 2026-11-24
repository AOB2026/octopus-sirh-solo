"use client";
import { useActionState } from "react";
import { SignatureManuscrite } from "@/components/signature-manuscrite";
import { signerAction } from "./actions";

export function FormulaireSignature({ jeton, nom }: { jeton: string; nom: string }) {
  const [e, action, enCours] = useActionState(signerAction, {});
  if (e.ok) return <section className="carte merci" role="status"><h2>Contrat signé ✓</h2><p className="merci-texte">{e.ok}</p></section>;
  return (
    <form action={action} className="carte formulaire bloc-signature">
      <input type="hidden" name="jeton" value={jeton} />
      <h2>Signer le contrat</h2>
      <p className="discret">Signataire : <strong>{nom}</strong>. Votre signature manuscrite est apposée sur le contrat, avec la date et l&apos;heure de signature.</p>
      <SignatureManuscrite libelle="Votre signature" />
      <label className="case"><input type="checkbox" name="accepte" required /> J&apos;ai lu le contrat et je l&apos;accepte (« lu et approuvé »).</label>
      {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
      <button type="submit" disabled={enCours}>{enCours ? "Signature…" : "Signer électroniquement"}</button>
    </form>
  );
}

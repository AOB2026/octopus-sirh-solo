"use client";
import { useActionState } from "react";
import { useSoumission } from "./soumission";
import type { Etat } from "@/app/(app)/gta-actions";

/** Formulaire générique branché sur une action serveur : message d'erreur/succès, saisie conservée en cas d'erreur. */
export function FormulaireAction({ action, children, bouton = "Enregistrer", className = "carte formulaire", vider = false, secondaire = false, afficherBouton = true, id }: {
  action: (e: Etat, f: FormData) => Promise<Etat>; children: React.ReactNode; bouton?: string; className?: string; vider?: boolean; secondaire?: boolean; afficherBouton?: boolean; id?: string;
}) {
  const [etat, act, enCours] = useActionState<Etat, FormData>(action, {});
  const { ref, surEnvoi } = useSoumission(act, etat, vider);
  return (
    <form ref={ref} onSubmit={surEnvoi} className={className} id={id}>
      {children}
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      {afficherBouton && <button type="submit" className={secondaire ? "secondaire" : undefined} disabled={enCours}>{bouton}</button>}
    </form>
  );
}

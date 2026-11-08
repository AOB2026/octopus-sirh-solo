"use client";
import { useState, useTransition } from "react";
import { saisirVisite } from "../lot5-actions";
import type { Etat } from "../gta-actions";
import { TYPES_VISITE } from "@/lib/visites";

/** Formulaire d'une ligne. Envoi sans « action » de formulaire pour que la saisie ne soit pas effacée par React après l'envoi. */
export function LigneVisite({ id, nom, dateRef }: { id: number; nom: string; dateRef: string }) {
  const [etat, setEtat] = useState<Etat>({});
  const [enCours, demarrer] = useTransition();
  return (
    <form className="decision" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); demarrer(async () => setEtat(await saisirVisite({}, fd))); }}>
      <input type="hidden" name="idCollaborateur" value={id} />
      <input type="date" name="date" max={dateRef} required aria-label={`Date de visite de ${nom}`} />
      <select name="type" aria-label={`Type de visite de ${nom}`} defaultValue="périodique">{TYPES_VISITE.map((t) => <option key={t}>{t}</option>)}</select>
      <button type="submit" className="secondaire" disabled={enCours}>Enregistrer</button>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
    </form>
  );
}

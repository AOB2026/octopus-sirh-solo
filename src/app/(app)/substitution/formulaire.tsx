"use client";
import { useActionState } from "react";
import { substituer } from "../lot5-actions";
import type { Etat } from "../gta-actions";
import { TYPES_ABSENCE } from "@/lib/gta";

export function FormulaireSubstitution({ personnes, dateRef }: { personnes: { id: number; libelle: string }[]; dateRef: string }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(substituer, {});
  return (
    <form action={action} className="carte formulaire" style={{ maxWidth: 520 }}>
      <label>Collaborateur
        <select name="idCollaborateur" required defaultValue="">
          <option value="" disabled>Choisir…</option>
          {personnes.map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}
        </select>
      </label>
      <label>Type d'absence<select name="type">{TYPES_ABSENCE.map((t) => <option key={t}>{t}</option>)}</select></label>
      <div className="deux-colonnes">
        <label>Du <input type="date" name="dateDebut" defaultValue={dateRef} required /></label>
        <label>Au <input type="date" name="dateFin" defaultValue={dateRef} required /></label>
      </div>
      <label>Commentaire<textarea name="commentaire" rows={2} maxLength={500} /></label>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      <button type="submit" disabled={enCours}>Enregistrer la demande</button>
    </form>
  );
}

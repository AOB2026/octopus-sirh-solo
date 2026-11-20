"use client";
import { useActionState, useState } from "react";
import { substituer } from "../lot5-actions";
import type { Etat } from "../gta-actions";
import { SOUS_TYPES_ABSENCE, TYPES_ABSENCE } from "@/lib/gta";

export function FormulaireSubstitution({ personnes, dateRef }: { personnes: { id: number; libelle: string }[]; dateRef: string }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(substituer, {});
  const [type, setType] = useState<string>(TYPES_ABSENCE[0]);
  return (
    <form action={action} className="carte formulaire" style={{ maxWidth: 520 }}>
      <label>Collaborateur
        <select name="idCollaborateur" required defaultValue="">
          <option value="" disabled>Choisir…</option>
          {personnes.map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}
        </select>
      </label>
      <label>Type d'absence<select name="type" value={type} onChange={(e) => setType(e.target.value)}>{TYPES_ABSENCE.map((t) => <option key={t}>{t}</option>)}</select></label>
      {SOUS_TYPES_ABSENCE[type] && <label>Motif<select name="sousType" required defaultValue=""><option value="" disabled>Choisir…</option>{SOUS_TYPES_ABSENCE[type].map((t) => <option key={t}>{t}</option>)}</select></label>}
      <label>Pièce justificative (facultatif pour une saisie RH)<input type="file" name="justificatif" accept=".pdf,.png,.jpg,.jpeg,.docx" /></label>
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

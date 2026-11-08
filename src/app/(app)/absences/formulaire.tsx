"use client";
import { useActionState, useMemo, useState } from "react";
import { soumettre, type Etat } from "../gta-actions";
import { TYPES_ABSENCE, compterJoursOuvres } from "@/lib/gta";

type Props = { soldeCp: number; soldeRtt: number; enAttenteCp: number; enAttenteRtt: number; freelance: boolean; dateRef: string };

export function FormulaireAbsence({ soldeCp, soldeRtt, enAttenteCp, enAttenteRtt, freelance, dateRef }: Props) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(soumettre, {});
  const [type, setType] = useState("CP");
  const [debut, setDebut] = useState(dateRef);
  const [fin, setFin] = useState(dateRef);

  const types = freelance ? TYPES_ABSENCE.filter((t) => t !== "CP" && t !== "RTT") : TYPES_ABSENCE;
  const jours = useMemo(() => (debut && fin ? compterJoursOuvres(debut, fin) : 0), [debut, fin]);
  const dispo = type === "CP" ? soldeCp - enAttenteCp : type === "RTT" ? soldeRtt - enAttenteRtt : null;
  const insuffisant = dispo !== null && jours > dispo;

  return (
    <form action={action} className="carte formulaire" style={{ maxWidth: 520 }}>
      <label>Type d'absence
        <select name="type" value={freelance && (type === "CP" || type === "RTT") ? "Autre" : type} onChange={(e) => setType(e.target.value)}>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <div className="deux-colonnes">
        <label>Du <input type="date" name="dateDebut" value={debut} onChange={(e) => { setDebut(e.target.value); if (e.target.value > fin) setFin(e.target.value); }} required /></label>
        <label>Au <input type="date" name="dateFin" value={fin} min={debut} onChange={(e) => setFin(e.target.value)} required /></label>
      </div>
      <p className="estimation" aria-live="polite">
        Durée : <strong>{jours} jour{jours > 1 ? "s" : ""} ouvré{jours > 1 ? "s" : ""}</strong> (week-ends et jours fériés exclus)
        {dispo !== null && <> · Solde disponible : <strong>{dispo} j</strong></>}
      </p>
      {jours === 0 && debut && fin && <p className="avertissement" role="status">Cette période ne contient aucun jour ouvré.</p>}
      {insuffisant && <p className="avertissement" role="status">Solde insuffisant : la demande sera refusée par l'application.</p>}
      <label>Commentaire (facultatif)
        <textarea name="commentaire" rows={2} maxLength={500} />
      </label>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      <button type="submit" disabled={enCours || jours === 0 || insuffisant}>{enCours ? "Envoi…" : "Envoyer la demande"}</button>
    </form>
  );
}

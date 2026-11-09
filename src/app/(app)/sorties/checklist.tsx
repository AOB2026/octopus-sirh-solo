"use client";
import { useActionState } from "react";
import { basculerTache, type Etat } from "./actions";

export type TacheVue = { id: number; libelle: string; responsable: string; echeance: string | null; fait: boolean; editable: boolean };

function Ligne({ t, idCollaborateur, retard }: { t: TacheVue; idCollaborateur: number; retard: boolean }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(basculerTache, {});
  return (
    <li>
      <form action={action} className="ligne-tache">
        <input type="hidden" name="id" value={t.id} /><input type="hidden" name="idCollaborateur" value={idCollaborateur} />
        <input type="hidden" name="fait" value={t.fait ? "0" : "1"} />
        <button type="submit" className={t.fait ? "petit" : "secondaire petit"} disabled={!t.editable || enCours} aria-pressed={t.fait} aria-label={`${t.fait ? "Marquer à faire" : "Marquer comme fait"} : ${t.libelle}`}>{t.fait ? "✓ Fait" : "À faire"}</button>
      </form>
      <span style={{ textDecoration: t.fait ? "line-through" : "none" }}>{t.libelle}</span>
      <span className="badge gris">{t.responsable}</span>
      {t.echeance && <small style={{ color: retard ? "var(--erreur)" : "var(--discret)" }}>{retard ? "en retard · " : ""}avant le {t.echeance.split("-").reverse().join("/")}</small>}
      {e.erreur && <span className="erreur" role="alert">{e.erreur}</span>}
    </li>
  );
}

export function ChecklistDepart({ taches, idCollaborateur, dateRef }: { taches: TacheVue[]; idCollaborateur: number; dateRef: string }) {
  return <ul className="liste-simple checklist">{taches.map((t) => <Ligne key={t.id} t={t} idCollaborateur={idCollaborateur} retard={!t.fait && t.echeance !== null && t.echeance < dateRef} />)}</ul>;
}

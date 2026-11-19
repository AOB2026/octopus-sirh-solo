"use client";
import { useState } from "react";

/** Sélection des créneaux : suggestions calculées sur le calendrier de l'organisateur + ajout manuel. */
export function ChoixCreneaux({ suggestions }: { suggestions: { valeur: string; libelle: string; jour: string }[] }) {
  const [libres, setLibres] = useState<string[]>([""]);
  const jours = [...new Set(suggestions.map((s) => s.jour))];
  return (
    <fieldset className="choix-creneaux">
      <legend>Créneaux proposés</legend>
      {suggestions.length > 0 ? <>
        <p className="discret">Créneaux libres dans votre calendrier (hors absences, jours fériés et rendez-vous déjà prévus). Cochez ceux que vous proposez.</p>
        <div className="grille-jours">{jours.map((j) => (
          <div key={j} className="jour-creneaux"><strong>{j}</strong>
            {suggestions.filter((s) => s.jour === j).map((s) => <label key={s.valeur} className="pastille-creneau"><input type="checkbox" name="creneau" value={s.valeur} /> {s.libelle}</label>)}
          </div>))}</div>
      </> : <p className="discret">Aucun créneau libre trouvé automatiquement : ajoutez-les ci-dessous.</p>}
      <p className="discret">Autres créneaux (date et heure de début) :</p>
      {libres.map((v, i) => <input key={i} type="datetime-local" name="creneauLibre" aria-label={`Créneau libre ${i + 1}`} value={v} step={900} onChange={(e) => setLibres((l) => l.map((x, k) => (k === i ? e.target.value : x)))} />)}
      <button type="button" className="secondaire petit" onClick={() => setLibres((l) => [...l, ""])}>Ajouter un créneau</button>
    </fieldset>
  );
}

"use client";
import { useActionState } from "react";
import { ouvrir } from "../paie-actions";
import type { Etat } from "../gta-actions";
import { MOIS } from "@/lib/paie";

export function FormulaireOuverture({ annee, mois }: { annee: number; mois: number }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(ouvrir, {});
  return (
    <form action={action} className="carte formulaire">
      <div className="deux-colonnes">
        <label>Mois<select name="mois" defaultValue={mois}>{MOIS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select></label>
        <label>Année<input type="number" name="annee" defaultValue={annee} min={2000} max={2100} /></label>
      </div>
      <label>Type de paie
        <select name="moteur" defaultValue="complet">
          <option value="complet">Paie complète 2026</option>
          <option value="simplifie">Paie simplifiée (forfaitaire)</option>
        </select>
      </label>
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      <button type="submit" disabled={enCours}>Ouvrir la période</button>
    </form>
  );
}

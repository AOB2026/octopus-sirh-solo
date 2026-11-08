"use client";
import { useActionState } from "react";
import { changerParametres } from "../../paie-actions";
import type { Etat } from "../../gta-actions";
import type { ParamPaie } from "@/lib/paie";

const v = (n: number) => String(n).replace(".", ",");
export function FormulaireParametres({ p }: { p: ParamPaie }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(changerParametres, {});
  const paliers = [...p.paliersAnciennete, ...Array(6).fill(null)].slice(0, 6);
  return (
    <form action={action} className="carte formulaire" style={{ maxWidth: 560 }}>
      <h3>Cotisations forfaitaires</h3>
      <div className="deux-colonnes">
        <label>Part salariale (% du brut)<input name="tauxSalarial" inputMode="decimal" defaultValue={v(p.tauxSalarial)} /></label>
        <label>Part patronale (% du brut)<input name="tauxPatronal" inputMode="decimal" defaultValue={v(p.tauxPatronal)} /></label>
      </div>
      <h3>Éléments fixes</h3>
      <div className="deux-colonnes">
        <label>Mutuelle, part salariale (€/mois)<input name="mutuelleSalariale" inputMode="decimal" defaultValue={v(p.mutuelleSalariale)} /></label>
        <label>Indemnité de transport (€/mois)<input name="transport" inputMode="decimal" defaultValue={v(p.transport)} /></label>
        <label>Ticket restaurant, valeur faciale (€)<input name="ticketValeur" inputMode="decimal" defaultValue={v(p.ticketValeur)} /></label>
        <label>Ticket restaurant, part employeur (%)<input name="ticketPartEmployeur" inputMode="decimal" defaultValue={v(p.ticketPartEmployeur)} /></label>
      </div>
      <label>Heures mensuelles de référence (taux horaire)<input name="heuresMensuelles" inputMode="decimal" defaultValue={v(p.heuresMensuelles)} /></label>
      <h3>Prime d'ancienneté par palier</h3>
      <p className="sous-titre">Pourcentage du salaire de base, selon les années d'ancienneté. Laissez vide pour supprimer un palier.</p>
      {paliers.map((x, i) => (
        <div className="deux-colonnes" key={i}>
          <label>Ancienneté (années)<input name={`annees${i}`} inputMode="numeric" defaultValue={x ? x.annees : ""} /></label>
          <label>Prime (%)<input name={`pourcent${i}`} inputMode="decimal" defaultValue={x ? v(x.pourcent) : ""} /></label>
        </div>
      ))}
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      <button type="submit" disabled={enCours}>Enregistrer</button>
    </form>
  );
}

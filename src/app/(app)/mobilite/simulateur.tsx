"use client";
import { useMemo, useState } from "react";
import { FormulaireAction } from "@/components/formulaire-action";
import { CARBURANTS, MODES, NAVIGO_2026, simuler, type Carburant, type Mode, type PrixCarburant } from "@/lib/mobilite";
import { choisirAction } from "./actions";

const eur = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

/** Simulateur de prime mobilité (lot 50) : comparaison des six modes et envoi du choix au N+1. */
export function SimulateurMobilite({ prix, date, distance, sourceDistance, initial }: { prix: PrixCarburant; date: string; distance: number | null; sourceDistance: string; initial?: Mode }) {
  const [mode, setMode] = useState<Mode>(initial ?? "transports_commun");
  const [km, setKm] = useState(distance ?? 10);
  const [jours, setJours] = useState(18);
  const [zones, setZones] = useState("toutes");
  const [abo, setAbo] = useState(0);
  const [carb, setCarb] = useState<Carburant>("gazole");
  const [conso, setConso] = useState(6.5);
  const [prixVelo, setPrixVelo] = useState(480);
  const sims = useMemo(() => (Object.keys(MODES) as Mode[]).map((m) => simuler({ mode: m, distanceKm: km, joursParMois: jours, zones, abonnementMensuel: abo, carburant: carb, consommation: conso, prixVeloAnnuel: prixVelo }, prix, date)), [km, jours, zones, abo, carb, conso, prixVelo, prix, date]);
  const choisi = sims.find((x) => x.mode === mode)!;
  const sourceKm = distance !== null && km === distance ? sourceDistance : "saisie";
  return (
    <>
      <div className="comparatif-mobilite" role="radiogroup" aria-label="Mode de déplacement">
        {sims.map((x) => (
          <button key={x.mode} type="button" role="radio" aria-checked={mode === x.mode} className={`carte mode-mobilite${mode === x.mode ? " choisi" : ""}${MODES[x.mode].douce ? " douce" : ""}`} onClick={() => setMode(x.mode)}>
            <strong>{MODES[x.mode].libelle}</strong>
            <span className="montant">{eur(x.total)}<small> / mois</small></span>
            <small>{x.co2AnnuelKg} kg CO₂ par an{MODES[x.mode].douce ? " · prime verte" : ""}</small>
          </button>
        ))}
      </div>
      <FormulaireAction action={choisirAction} bouton="Envoyer mon choix au manager" className="carte formulaire large">
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="sourceDistance" value={sourceKm} />
        <label>Distance domicile-travail (aller, km)<input type="number" name="distanceKm" min={0.1} max={200} step={0.1} value={km} onChange={(e) => setKm(Number(e.target.value))} required /></label>
        <label>Jours travaillés sur site par mois<input type="number" name="joursParMois" min={1} max={23} value={jours} onChange={(e) => setJours(Number(e.target.value))} /></label>
        {mode === "transports_commun" && <label>Forfait Navigo<select name="zones" value={zones} onChange={(e) => setZones(e.target.value)}>{Object.entries(NAVIGO_2026).map(([z, p]) => <option key={z} value={z}>{z === "toutes" ? "Toutes zones" : `Zones ${z}`} : {p.toLocaleString("fr-FR")} €</option>)}</select></label>}
        {mode === "train" && <label>Prix mensuel de l&apos;abonnement (€)<input type="number" name="abonnementMensuel" min={1} max={500} step={0.01} value={abo || ""} onChange={(e) => setAbo(Number(e.target.value))} required /></label>}
        {mode === "voiture" && <>
          <label>Énergie<select name="carburant" value={carb} onChange={(e) => setCarb(e.target.value as Carburant)}>{Object.entries(CARBURANTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {carb !== "electrique" && <label>Consommation (L/100 km)<input type="number" name="consommation" min={2} max={20} step={0.1} value={conso} onChange={(e) => setConso(Number(e.target.value))} /></label>}
        </>}
        {mode === "velo_electrique" && <label>Coût annuel du vélo électrique (€)<input type="number" name="prixVeloAnnuel" min={0} max={2000} value={prixVelo} onChange={(e) => setPrixVelo(Number(e.target.value))} /></label>}
        <div className="detail-mobilite" aria-live="polite">
          <table><caption>Détail : {MODES[mode].libelle}</caption><tbody>
            {choisi.lignes.map((l) => <tr key={l.libelle}><td>{l.libelle}</td><td>{eur(l.montant)}</td><td><small>{l.nature === "abonnement" ? "remboursement exonéré" : l.nature === "gain_non_soumis" ? "exonéré" : "soumis à cotisations"}</small></td></tr>)}
            <tr><th scope="row">Total mensuel</th><th>{eur(choisi.total)}</th><td><small>frais estimés : {eur(choisi.frais)}</small></td></tr>
          </tbody></table>
          <ul className="notes-mobilite">{choisi.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      </FormulaireAction>
    </>
  );
}

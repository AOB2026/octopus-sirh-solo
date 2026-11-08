"use client";
import { useActionState, useState } from "react";
import { useSoumission } from "@/components/soumission";
import { ajouterCampagne, changerCampagne, enregistrerEntretien, signer, rouvrir, ajouterObjectif, avancerObjectif, fixerPotentiel, type Etat } from "./actions";
import { NOTES, SECTIONS, STATUTS_OBJECTIF, LIBELLE_OBJECTIF, TYPES_ENTRETIEN, LIBELLE_TYPE } from "@/lib/performance";

const vide: Etat = {};
function Message({ e }: { e: Etat }) {
  return <>{e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}{e.ok && <p className="succes" role="status">{e.ok}</p>}</>;
}

export function FormulaireCampagne({ annee }: { annee: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(ajouterCampagne, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <label>Intitulé<input name="intitule" required minLength={3} defaultValue={`Entretiens annuels ${annee}`} /></label>
      <div className="trois-colonnes">
        <label>Type<select name="typeEntretien">{TYPES_ENTRETIEN.map((t) => <option key={t} value={t}>{LIBELLE_TYPE[t]}</option>)}</select></label>
        <label>Année<input name="annee" type="number" min={2000} max={2100} defaultValue={annee} required /></label>
        <label>Services (codes, facultatif)<input name="services" placeholder="LOG, VENTES — vide = tous" /></label>
      </div>
      <div className="deux-colonnes"><label>Début<input type="date" name="dateDebut" required /></label><label>Fin<input type="date" name="dateFin" required /></label></div>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Créer la campagne (brouillon)</button></div>
    </form>
  );
}

export function ActionCampagne({ id, action: act, libelle, danger }: { id: number; action: "ouvrir" | "cloturer"; libelle: string; danger?: boolean }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(changerCampagne, vide);
  return (<form action={action} style={{ display: "inline-grid", gap: 6 }}><input type="hidden" name="id" value={id} /><input type="hidden" name="action" value={act} /><button type="submit" className={danger ? "secondaire" : ""} disabled={enCours}>{libelle}</button><Message e={e} /></form>);
}

export type DonneesEntretien = { id: number; dateEntretien: string; noteGlobale: number | null; valeurs: Record<string, string>; ref: string };

/** Formulaire du manager : cinq sections, note globale et date. Enregistrement en brouillon ou soumission. */
export function FormulaireEntretien({ d }: { d: DonneesEntretien }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(enregistrerEntretien, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large">
      <input type="hidden" name="id" value={d.id} />
      <div className="deux-colonnes">
        <label>Date de l'entretien<input type="date" name="dateEntretien" defaultValue={d.dateEntretien} max={d.ref} /></label>
        <label>Note globale<select name="noteGlobale" defaultValue={d.noteGlobale ?? ""}><option value="">— à choisir —</option>{NOTES.map((n) => <option key={n.valeur} value={n.valeur}>{n.valeur} — {n.libelle}</option>)}</select></label>
      </div>
      {SECTIONS.map((s) => (
        <label key={s.cle}>{s.titre}<small style={{ color: "var(--discret)", fontWeight: 400 }}> — {s.aide}</small>
          <textarea name={s.cle} rows={4} maxLength={4000} defaultValue={d.valeurs[s.cle] ?? ""} /></label>
      ))}
      <Message e={e} />
      <div className="boutons">
        <button type="submit" name="action" value="enregistrer" className="secondaire" disabled={enCours}>Enregistrer le brouillon</button>
        <button type="submit" name="action" value="soumettre" disabled={enCours}>Soumettre au collaborateur</button>
      </div>
    </form>
  );
}

export function FormulaireSignature({ id }: { id: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(signer, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <input type="hidden" name="id" value={id} />
      <label>Votre commentaire (facultatif)<textarea name="commentaire" rows={3} maxLength={2000} /></label>
      <p className="estimation">En signant, vous confirmez avoir pris connaissance du contenu de l'entretien. La signature n'implique pas votre accord sur l'évaluation : utilisez le commentaire pour exprimer un désaccord.</p>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Signer l'entretien</button></div>
    </form>
  );
}

export function Reouverture({ id }: { id: number }) {
  const [ouvert, setOuvert] = useState(false);
  const [e, action, enCours] = useActionState<Etat, FormData>(rouvrir, vide);
  if (!ouvert) return <button type="button" className="secondaire" onClick={() => setOuvert(true)}>Rouvrir l'entretien</button>;
  return (
    <form action={action} className="decision"><input type="hidden" name="id" value={id} />
      <input name="motif" placeholder="Motif de la réouverture" required minLength={3} aria-label="Motif de la réouverture" />
      <div className="boutons"><button type="submit" className="danger petit" disabled={enCours}>Confirmer</button><button type="button" className="secondaire petit" onClick={() => setOuvert(false)}>Retour</button></div>
      <Message e={e} /></form>
  );
}

export function FormulaireObjectif({ idCollaborateur, idEntretien, personnes }: { idCollaborateur?: number; idEntretien?: number; personnes?: { valeur: string; libelle: string }[] }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(ajouterObjectif, vide);
  const { ref, surEnvoi } = useSoumission(action, e, true);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      {idEntretien && <input type="hidden" name="idEntretien" value={idEntretien} />}
      {idCollaborateur ? <input type="hidden" name="idCollaborateur" value={idCollaborateur} /> : <label>Pour<select name="idCollaborateur" required>{personnes?.map((p) => <option key={p.valeur} value={p.valeur}>{p.libelle}</option>)}</select></label>}
      <div className="deux-colonnes"><label>Objectif<input name="intitule" required minLength={3} /></label><label>Échéance<input type="date" name="echeance" required /></label></div>
      <label>Description (indicateur de réussite)<textarea name="description" rows={2} /></label>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>Ajouter l'objectif</button></div>
    </form>
  );
}

export function SuiviObjectif({ id, avancement, statut, libre }: { id: number; avancement: number; statut: string; libre: boolean }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(avancerObjectif, vide);
  return (
    <form action={action} className="decision" style={{ minWidth: 200 }}>
      <input type="hidden" name="id" value={id} />
      <label style={{ fontSize: 12 }}>Avancement : <output>{avancement}</output> %
        <input type="range" name="avancement" min={0} max={100} step={5} defaultValue={avancement} onChange={(ev) => { const o = ev.currentTarget.parentElement?.querySelector("output"); if (o) o.textContent = ev.currentTarget.value; }} /></label>
      <select name="statut" defaultValue={statut} aria-label="Statut de l'objectif">{STATUTS_OBJECTIF.filter((s) => libre || s === "en_cours" || s === "atteint").map((s) => <option key={s} value={s}>{LIBELLE_OBJECTIF[s]}</option>)}</select>
      <button type="submit" className="secondaire petit" disabled={enCours}>Mettre à jour</button>
      <Message e={e} />
    </form>
  );
}

export function PotentielSelect({ id, niveau }: { id: number; niveau: number | null }) {
  const [e, action] = useActionState<Etat, FormData>(fixerPotentiel, vide);
  return (
    <form action={action} style={{ display: "inline-flex", gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      <select name="niveau" defaultValue={niveau ?? ""} aria-label="Potentiel"><option value="" disabled>—</option><option value="1">1 — limité</option><option value="2">2 — confirmé</option><option value="3">3 — fort</option></select>
      <button type="submit" className="secondaire petit">OK</button>
      {e.erreur && <span className="erreur">{e.erreur}</span>}
    </form>
  );
}

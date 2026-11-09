"use client";
import { useActionState, useRef, useState } from "react";
import { useSoumission } from "@/components/soumission";
import { sauverModele, retirerModele, produireCourriers, type Etat } from "./actions";
import { VARIABLES } from "@/lib/courriers";

const vide: Etat = {};
const Message = ({ e }: { e: Etat }) => <>{e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}{e.ok && <p className="succes" role="status">{e.ok}</p>}</>;

export function FormulaireModele({ modele }: { modele?: { id: number; libelle: string; objet: string; corps: string } }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(sauverModele, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      {modele && <input type="hidden" name="id" value={modele.id} />}
      <label>Nom du modèle<input name="libelle" required minLength={3} maxLength={120} defaultValue={modele?.libelle} /></label>
      <label>Objet du courrier<input name="objet" required minLength={3} maxLength={200} defaultValue={modele?.objet} /></label>
      <label>Texte (une ligne vide sépare les paragraphes)<textarea name="corps" required rows={12} maxLength={8000} defaultValue={modele?.corps} /></label>
      <details><summary>Variables disponibles</summary>
        <ul className="liste-simple">{VARIABLES.map((v) => <li key={v.cle}><code>{`{{${v.cle}}}`}</code> {v.libelle}</li>)}</ul>
      </details>
      <Message e={e} />
      <div className="boutons"><button type="submit" disabled={enCours}>{modele ? "Enregistrer" : "Créer le modèle"}</button></div>
    </form>
  );
}

export function SupprimerModele({ id }: { id: number }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(retirerModele, vide);
  return (
    <form action={action} className="formulaire">
      <input type="hidden" name="id" value={id} />
      <Message e={e} />
      <button type="submit" className="danger" disabled={enCours}>Supprimer ce modèle</button>
    </form>
  );
}

export function FormulaireGeneration({ modeles, personnes, service }: { modeles: { id: number; libelle: string }[]; personnes: { id: number; nom: string; service: string }[]; service: string }) {
  const [e, action, enCours] = useActionState<Etat, FormData>(produireCourriers, vide);
  const { ref, surEnvoi } = useSoumission(action, e, false);
  const [nb, setNb] = useState(0);
  const liste = useRef<HTMLFieldSetElement>(null);
  const cases = () => [...(liste.current?.querySelectorAll<HTMLInputElement>("input[name=ids]") ?? [])];
  const maj = () => setNb(cases().filter((c) => c.checked).length);
  const toutes = (v: boolean) => { cases().forEach((c) => (c.checked = v)); maj(); };
  const apercu = () => {
    const f = ref.current; if (!f) return;
    const fd = new FormData(f);
    const premier = cases().find((c) => c.checked)?.value;
    if (!premier) return;
    const q = new URLSearchParams({ modele: String(fd.get("modele")), collab: premier, date_evenement: String(fd.get("date_evenement") ?? ""), lieu: String(fd.get("lieu") ?? ""), precision: String(fd.get("precision") ?? "") });
    window.open(`/api/documents/apercu?${q}`, "_blank");
  };
  return (
    <form ref={ref} onSubmit={surEnvoi} className="formulaire large carte">
      <label>Modèle<select name="modele" required>{modeles.map((m) => <option key={m.id} value={m.id}>{m.libelle}</option>)}</select></label>
      <div className="trois-colonnes">
        <label>Date (variable <code>{"{{date_evenement}}"}</code>)<input type="date" name="date_evenement" /></label>
        <label>Lieu (<code>{"{{lieu}}"}</code>)<input name="lieu" maxLength={120} /></label>
        <label>Précision (<code>{"{{precision}}"}</code>)<input name="precision" maxLength={400} /></label>
      </div>
      <fieldset ref={liste} className="cases-personnes">
        <legend>Destinataires{service ? ` (service ${service})` : ""} — {nb} sélectionné{nb > 1 ? "s" : ""}</legend>
        <div className="boutons"><button type="button" className="secondaire petit" onClick={() => toutes(true)}>Tout sélectionner</button><button type="button" className="secondaire petit" onClick={() => toutes(false)}>Tout désélectionner</button></div>
        <div className="liste-cases">{personnes.map((p) => <label key={p.id}><input type="checkbox" name="ids" value={p.id} onChange={maj} /> {p.nom} <small>({p.service})</small></label>)}</div>
      </fieldset>
      <Message e={e} />
      <div className="boutons">
        <button type="button" className="secondaire" onClick={apercu} disabled={nb === 0}>Aperçu PDF (premier destinataire)</button>
        <button type="submit" disabled={enCours || nb === 0}>Générer et archiver</button>
      </div>
    </form>
  );
}

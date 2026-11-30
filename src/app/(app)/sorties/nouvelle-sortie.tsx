"use client";
import Link from "next/link";
import { useActionState, useMemo, useRef, useState } from "react";
import { SelectRecherche } from "@/components/select-recherche";
import { MOTIFS_SORTIE, motifsCompatibles } from "@/lib/pilotage";
import { CATEGORIES_TACHE, procedureSortie, sortieConseillee, tachesProcedure, type CspSortie } from "@/lib/offboarding";
import { ajouterSortieAction, type Etat } from "./actions";

export type Partant = { id: number; nom: string; csp: CspSortie; embauche: string; contrat: string; finContrat: string | null; service: string };
const fr = (d: string) => d.split("-").reverse().join("/");
const mois = (a: string, b: string) => { const [y1, m1, d1] = a.split("-").map(Number), [y2, m2, d2] = b.split("-").map(Number); return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0); };

/** Lot 70 : « Ajouter une sortie » — selon le motif, la démarche, les délais et la checklist d'offboarding s'affichent avant l'enregistrement. */
export function NouvelleSortie({ partants, dateRef }: { partants: Partant[]; dateRef: string }) {
  const d = useRef<HTMLDialogElement>(null);
  const [e, action, enCours] = useActionState<Etat, FormData>(ajouterSortieAction, {});
  const [id, setId] = useState(""), [motif, setMotif] = useState<string>("Démission"), [notif, setNotif] = useState(dateRef), [sortie, setSortie] = useState(""), [manuel, setManuel] = useState(false);
  const p = partants.find((x) => String(x.id) === id);
  const proc = useMemo(() => procedureSortie(motif, p?.csp ?? "Employé", p ? Math.max(0, mois(p.embauche, notif)) : 0), [motif, p, notif]);
  const conseil = motif === "Fin de CDD" && p?.finContrat ? p.finContrat : sortieConseillee(motif, notif, proc);
  const date = manuel && sortie ? sortie : conseil;
  const taches = tachesProcedure(proc, date);
  const choisir = (v: string) => { setId(v); const x = partants.find((y) => String(y.id) === v); if (!x) return; const ok = motifsCompatibles(x.contrat); if (x.contrat === "CDD") setMotif("Fin de CDD"); else if (["Stage", "Alternance"].includes(x.contrat)) setMotif("Fin de stage ou d'alternance"); else if (!ok.includes(motif)) setMotif(ok[0]); };
  const motifs = p ? motifsCompatibles(p.contrat) : [...MOTIFS_SORTIE];
  const lien = e.ok?.match(/\/sorties\/\d+/)?.[0];
  return (
    <>
      <div className="carte appel-creation">
        <span className="appel-icone" aria-hidden="true">＋</span>
        <div><strong>Ajouter une sortie</strong><p className="discret">Choisissez le motif : la démarche, les délais à respecter et la checklist d&apos;offboarding s&apos;affichent aussitôt.</p></div>
        <button type="button" className="bouton-plus grand" aria-label="Ajouter une sortie" onClick={() => d.current?.showModal()}>+</button>
      </div>
      <dialog ref={d} className="popup popup-large" aria-labelledby="t-sortie">
        <div className="popup-entete"><div><h2 id="t-sortie">Nouvelle sortie</h2><p className="discret">Démarche et délais : Code du travail et convention collective IDCC 2216 (indicatif).</p></div><button type="button" className="secondaire petit" onClick={() => d.current?.close()} aria-label="Fermer">✕</button></div>
        {e.ok ? <div className="merci"><h2>Sortie enregistrée ✓</h2><p>La checklist de départ a été créée.</p>{lien && <p><Link className="btn" href={lien}>Ouvrir la démarche et la checklist</Link></p>}</div> : (
        <form action={action} className="formulaire pleine-largeur creation-emploi">
          <section className="bloc-emploi">
            <h3><span className="pastille-etape">1</span>Collaborateur et motif</h3>
            <div className="trois-colonnes">
              <SelectRecherche nom="idCollaborateur" libelle="Collaborateur *" requis options={partants.map((x) => ({ valeur: String(x.id), libelle: x.nom }))} defaut="" onChange={choisir} />
              <label>Motif de sortie *<select name="motif" value={motif} onChange={(x) => setMotif(x.target.value)}>{motifs.map((m) => <option key={m}>{m}</option>)}</select></label>
              <label>Date de notification<input type="date" value={notif} onChange={(x) => setNotif(x.target.value)} /></label>
            </div>
            {p && <p className="discret">{p.csp} · {p.contrat}{p.finContrat ? ` (fin prévue le ${fr(p.finContrat)})` : ""} · entrée le {fr(p.embauche)} · service {p.service}</p>}
          </section>
          <section className="bloc-emploi procedure-sortie" aria-live="polite">
            <h3><span className="pastille-etape">2</span>Démarche et délais : {motif}</h3>
            <p>{proc.resume}</p>
            <div className="deux-colonnes">
              <div><h4>Démarche</h4><ol className="etapes-demarche">{proc.demarche.map((x) => <li key={x}>{x}</li>)}</ol></div>
              <div><h4>Délais à respecter</h4><dl className="delais">{proc.delais.map((x) => <div key={x.libelle}><dt>{x.libelle}</dt><dd>{x.valeur}</dd></div>)}</dl></div>
            </div>
          </section>
          <section className="bloc-emploi">
            <h3><span className="pastille-etape">3</span>Date de sortie et checklist d&apos;offboarding</h3>
            <div className="trois-colonnes">
              <label>Date de sortie *<input type="date" name="dateSortie" required value={date} onChange={(x) => { setManuel(true); setSortie(x.target.value); }} /></label>
              <p className="discret">Date conseillée : {fr(conseil)}{proc.preavisMois ? ` (notification + préavis de ${proc.preavisMois} mois)` : ""}.</p>
            </div>
            <div className="checklist-categories">{CATEGORIES_TACHE.map((c) => { const l = taches.filter((t) => t.categorie === c); return l.length ? (
              <div key={c} className={`groupe-taches cat-${c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}`}><h4>{c} <small>({l.length})</small></h4><ul>{l.map((t) => <li key={t.libelle}><span>{t.libelle}</span><small>{t.responsable} · avant le {fr(t.echeance)}</small></li>)}</ul></div>) : null; })}</div>
          </section>
          {e.erreur && <p className="erreur" role="alert">{e.erreur}</p>}
          <button type="submit" className="danger" disabled={enCours}>{enCours ? "Enregistrement…" : "Enregistrer la sortie et créer la checklist"}</button>
        </form>)}
      </dialog>
    </>
  );
}

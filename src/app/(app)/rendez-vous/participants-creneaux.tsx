"use client";
import { useMemo, useState } from "react";

type Personne = { id: number; prenom: string; nom: string; poste: string; service: string };
type Creneau = { valeur: string; libelle: string; jour: string; indispo: number[] };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Participants (avec recherche) et créneaux proposés : les créneaux libres pour tous les invités cochés sont mis en avant ;
 * pour les autres, le nombre d'invités indisponibles (absence ou autre rendez-vous) est affiché.
 */
export function ParticipantsEtCreneaux({ personnes, creneaux }: { personnes: Personne[]; creneaux: Creneau[] }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [libres, setLibres] = useState<string[]>([""]);
  const [communsSeuls, setCommunsSeuls] = useState(false);
  const nom = useMemo(() => new Map(personnes.map((p) => [p.id, `${p.prenom} ${p.nom}`])), [personnes]);
  const visibles = personnes.filter((p) => !q || norm(`${p.prenom} ${p.nom} ${p.poste} ${p.service}`).includes(norm(q)));
  const etat = creneaux.map((c) => c.indispo.filter((i) => sel.has(i)));
  const nbCommuns = etat.filter((x) => x.length === 0).length;
  const jours = [...new Set(creneaux.map((c) => c.jour))];
  const basculer = (id: number, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  return (
    <>
      <fieldset className="participants-rdv">
        <legend>Participants <small>({sel.size} sélectionné{sel.size > 1 ? "s" : ""} sur {personnes.length})</small></legend>
        {personnes.length === 0 ? <p>Personne à convoquer dans votre périmètre.</p> : <>
          <label className="sr-only" htmlFor="recherche-participants">Rechercher un participant</label>
          <input id="recherche-participants" type="search" placeholder="Rechercher un participant (nom, poste, service)…" value={q} onChange={(e) => setQ(e.target.value)} className="recherche-liste" />
          {visibles.length < personnes.length && <button type="button" className="bouton-lien" onClick={() => visibles.forEach((p) => basculer(p.id, true))}>Cocher les {visibles.length} résultats</button>}
          <div className="liste-cases">{personnes.map((p) => (
            <label key={p.id} className="case" hidden={!visibles.includes(p)}><input type="checkbox" name="participants" value={p.id} checked={sel.has(p.id)} onChange={(e) => basculer(p.id, e.target.checked)} /> {p.prenom} {p.nom} <small>· {p.poste}</small></label>
          ))}</div>
        </>}
      </fieldset>
      <fieldset className="choix-creneaux">
        <legend>Créneaux proposés</legend>
        {creneaux.length > 0 ? <>
          <p className="discret">Créneaux libres dans votre calendrier.{sel.size > 0 ? <> <strong>{nbCommuns} créneau{nbCommuns > 1 ? "x" : ""} libre{nbCommuns > 1 ? "s" : ""} pour tous les participants</strong> (en vert).</> : " Cochez des participants pour voir les créneaux communs."}</p>
          {sel.size > 0 && <label className="case"><input type="checkbox" checked={communsSeuls} onChange={(e) => setCommunsSeuls(e.target.checked)} /> N&apos;afficher que les créneaux communs</label>}
          {sel.size > 0 && <p className="legende-creneaux"><span className="pastille-legende commun" /> libre pour tous <span className="pastille-legende partiel" /> au moins un indisponible</p>}
          <div className="grille-jours">{jours.map((j) => {
            const ici = creneaux.map((c, i) => ({ c, ko: etat[i] })).filter((x) => x.c.jour === j && (!communsSeuls || x.ko.length === 0));
            if (!ici.length) return null;
            return (
              <div key={j} className="jour-creneaux">
                <p className="jour-entete"><strong>{j}</strong> <small>{`${ici.length} créneau(x)`}</small></p>
                <div className="creneaux-jour">
                  {ici.map(({ c, ko }) => (
                    <label key={c.valeur} className={`pastille-creneau${sel.size && !ko.length ? " commun" : ""}${ko.length ? " partiel" : ""}`} title={ko.length ? `Indisponible : ${ko.map((i) => nom.get(i)).join(", ")}` : sel.size ? "Libre pour tous" : undefined}>
                      <input type="checkbox" name="creneau" value={c.valeur} />
                      <span className="heure">{c.libelle}</span>
                      {sel.size > 0 && (ko.length ? <small className="dispo-ko">{`${ko.length} indispo.`}</small> : <small className="dispo-ok" aria-label="libre pour tous">✓</small>)}
                    </label>
                  ))}
                </div>
              </div>
            );
          })}</div>
        </> : <p className="discret">Aucun créneau libre trouvé automatiquement : ajoutez-les ci-dessous.</p>}
        <p className="discret">Autres créneaux (date et heure de début) :</p>
        {libres.map((v, i) => <input key={i} type="datetime-local" name="creneauLibre" aria-label={`Créneau libre ${i + 1}`} value={v} step={900} onChange={(e) => setLibres((l) => l.map((x, k) => (k === i ? e.target.value : x)))} />)}
        <button type="button" className="secondaire petit" onClick={() => setLibres((l) => [...l, ""])}>Ajouter un créneau</button>
      </fieldset>
    </>
  );
}

/** Liens (https) à joindre au rendez-vous. */
export function LiensRdv() {
  const [n, setN] = useState(1);
  return (
    <fieldset className="liens-rdv">
      <legend>Liens utiles (facultatif)</legend>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="deux-colonnes">
          <label>Libellé<input name="lienLibelle" maxLength={100} placeholder="Ordre du jour partagé" /></label>
          <label>Adresse (https)<input name="lienUrl" type="url" placeholder="https://…" /></label>
        </div>
      ))}
      {n < 10 && <button type="button" className="secondaire petit" onClick={() => setN(n + 1)}>Ajouter un lien</button>}
    </fieldset>
  );
}

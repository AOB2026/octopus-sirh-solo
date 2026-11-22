"use client";
import { useId, useState } from "react";

type P = { id: string; nom: string; detail: string };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** « Nom, matricule ou poste » : suggestions pendant la saisie, une ou plusieurs personnes sélectionnables ; le texte libre reste un filtre. */
export function ChoixPersonnes({ personnes, choisies, texte }: { personnes: P[]; choisies: string[]; texte: string }) {
  const id = useId();
  const [q, setQ] = useState(texte), [sel, setSel] = useState<string[]>(choisies), [ouvert, setOuvert] = useState(false), [actif, setActif] = useState(0);
  const sugg = q.trim().length >= 2 ? personnes.filter((p) => !sel.includes(p.id) && norm(`${p.nom} ${p.detail}`).includes(norm(q.trim()))).slice(0, 8) : [];
  const ajouter = (p: P) => { setSel((s) => [...s, p.id]); setQ(""); setOuvert(false); setActif(0); };
  const parId = new Map(personnes.map((p) => [p.id, p]));
  return (
    <div className="choix-personnes">
      <label htmlFor={`${id}-q`}>Nom, matricule ou poste</label>
      <input id={`${id}-q`} type="search" name="f_recherche" value={q} autoComplete="off" role="combobox" aria-expanded={ouvert && sugg.length > 0} aria-controls={`${id}-l`} aria-autocomplete="list"
        placeholder="Tapez au moins 2 lettres…" onChange={(e) => { setQ(e.target.value); setOuvert(true); setActif(0); }} onFocus={() => setOuvert(true)} onBlur={() => setTimeout(() => setOuvert(false), 150)}
        onKeyDown={(e) => {
          if (!sugg.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActif((a) => Math.min(a + 1, sugg.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActif((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && ouvert) { e.preventDefault(); ajouter(sugg[actif]); }
        }} />
      {ouvert && sugg.length > 0 && <ul id={`${id}-l`} role="listbox" className="suggestions" aria-label="Suggestions">
        {sugg.map((p, i) => <li key={p.id} role="option" aria-selected={i === actif} className={i === actif ? "actif" : undefined} onMouseDown={(e) => { e.preventDefault(); ajouter(p); }}>{p.nom} <small>{p.detail}</small></li>)}
      </ul>}
      <input type="hidden" name="f_personnes" value={sel.join(",")} />
      {sel.length > 0 && <ul className="puces-personnes" aria-label="Personnes sélectionnées">
        {sel.map((v) => <li key={v}>{parId.get(v)?.nom ?? v}<button type="button" aria-label={`Retirer ${parId.get(v)?.nom ?? v}`} onClick={() => setSel((s) => s.filter((x) => x !== v))}>×</button></li>)}
        <li><button type="button" className="bouton-lien" onClick={() => setSel([])}>Tout retirer</button></li>
      </ul>}
    </div>
  );
}

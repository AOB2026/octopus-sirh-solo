"use client";
import { useId, useState } from "react";

type Option = { valeur: string; libelle: string; groupe?: string; detail?: string };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Cases à cocher avec barre de recherche, « Tout cocher » (vert) et « Tout décocher » (rouge) par groupe. Les cases masquées par la recherche restent envoyées. */
export function ListeFiltrable({ nom, options, cochees, legende, placeholder = "Rechercher…", ouvert = true }: { nom: string; options: Option[]; cochees: string[]; legende: string; placeholder?: string; ouvert?: boolean }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(() => new Set(cochees));
  const id = useId();
  const groupes = [...new Set(options.map((o) => o.groupe ?? ""))];
  const visible = (o: Option) => !q || norm(`${o.libelle} ${o.groupe ?? ""} ${o.detail ?? ""}`).includes(norm(q));
  const basculer = (v: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(v); else n.delete(v); return n; });
  return (
    <fieldset className="liste-filtrable">
      <legend>{legende} <small>({sel.size} sélectionné{sel.size > 1 ? "s" : ""})</small></legend>
      <label className="sr-only" htmlFor={`${id}-q`}>{placeholder}</label>
      <input id={`${id}-q`} type="search" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} className="recherche-liste" />
      {groupes.map((g) => {
        const opts = options.filter((o) => (o.groupe ?? "") === g);
        const vis = opts.filter(visible);
        const toutes = opts.every((o) => sel.has(o.valeur));
        return (
          <details key={g || "x"} open={ouvert || !!q} hidden={!vis.length} className="groupe-liste">
            {g && <summary>{g} <small>({opts.filter((o) => sel.has(o.valeur)).length}/{opts.length})</small></summary>}
            <p className="tout-cocher">
              <button type="button" className="bouton-cocher" disabled={toutes} onClick={() => opts.forEach((o) => basculer(o.valeur, true))}>Tout cocher</button>
              <button type="button" className="bouton-decocher" disabled={!opts.some((o) => sel.has(o.valeur))} onClick={() => opts.forEach((o) => basculer(o.valeur, false))}>Tout décocher</button>
            </p>
            <div className="cases-grille">
              {opts.map((o) => (
                <label key={o.valeur} className="case" hidden={!visible(o)}>
                  <input type="checkbox" name={nom} value={o.valeur} checked={sel.has(o.valeur)} onChange={(e) => basculer(o.valeur, e.target.checked)} /> {o.libelle}{o.detail && <small> · {o.detail}</small>}
                </label>
              ))}
            </div>
          </details>
        );
      })}
    </fieldset>
  );
}

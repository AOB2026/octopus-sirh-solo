"use client";
import { useId, useState } from "react";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Liste déroulante avec saisie pour trouver plus vite une option (le premier résultat est sélectionné). */
export function SelectRecherche({ nom, libelle, options, defaut = "", vide = "Aucun", requis = false, onChange }: { nom: string; libelle: string; options: { valeur: string; libelle: string }[]; defaut?: string; vide?: string; requis?: boolean; onChange?: (v: string) => void }) {
  const id = useId();
  const [q, setQ] = useState(""), [val, setV] = useState(defaut);
  const setVal = (v: string) => { setV(v); onChange?.(v); };
  const vis = options.filter((o) => !q || norm(o.libelle).includes(norm(q)));
  return (
    <div className="select-recherche">
      <label htmlFor={`${id}-s`}>{libelle}</label>
      <input type="search" aria-label={`Rechercher : ${libelle}`} placeholder="Tapez un nom…" value={q} onChange={(e) => { setQ(e.target.value); const v = options.filter((o) => norm(o.libelle).includes(norm(e.target.value))); if (e.target.value && v.length) setVal(v[0].valeur); }} />
      <select id={`${id}-s`} name={nom} value={val} onChange={(e) => setVal(e.target.value)} required={requis}>
        {!requis && <option value="">{vide}</option>}
        {(vis.some((o) => o.valeur === val) || !val ? vis : [...options.filter((o) => o.valeur === val), ...vis]).map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
      </select>
    </div>
  );
}

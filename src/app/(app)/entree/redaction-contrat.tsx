"use client";
import { useRef, useState } from "react";
import type { Clause } from "@/lib/entree";

type Article = { titre: string; valeur: string; auto: string };

/** Lot 72 : rédaction du contrat (texte automatique par article, clauses supplémentaires à partir de modèles). */
export function RedactionContrat({ preambule, preambuleAuto, articles, clauses, clausesSup, modeles }: {
  preambule: string; preambuleAuto: string; articles: Article[]; clauses: string; clausesSup: Clause[]; modeles: Clause[];
}) {
  const [pre, setPre] = useState(preambule);
  const [arts, setArts] = useState(articles.map((a) => a.valeur));
  const [sup, setSup] = useState<Clause[]>(clausesSup);
  const choix = useRef<HTMLSelectElement>(null);
  const majSup = (i: number, k: keyof Clause, v: string) => setSup((l) => l.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  const ajouterModele = () => {
    const m = modeles.find((x) => x.titre === choix.current?.value);
    if (m) setSup((l) => [...l, { ...m }]);
    if (choix.current) choix.current.value = "";
  };
  const deja = new Set(sup.map((c) => c.titre));
  return (
    <div className="redaction-blocs">
      <div className="bloc-article">
        <div className="bloc-article-entete"><span className="titre-article">Préambule</span>
          {pre !== preambuleAuto && <><span className="badge-modifie">rédigé à la main</span><button type="button" className="bouton-lien" onClick={() => setPre(preambuleAuto)}>Revenir au texte automatique</button></>}</div>
        <textarea name="preambule" aria-label="Préambule" rows={4} maxLength={4000} value={pre} onChange={(e) => setPre(e.target.value)} />
      </div>
      {articles.map((a, i) => (
        <div className="bloc-article" key={a.titre}>
          <div className="bloc-article-entete"><span className="titre-article">{a.titre}</span>
            {arts[i] !== a.auto && <><span className="badge-modifie">rédigé à la main</span><button type="button" className="bouton-lien" onClick={() => setArts((l) => l.map((x, j) => (j === i ? a.auto : x)))}>Revenir au texte automatique</button></>}</div>
          <textarea name={`article:${a.titre}`} aria-label={a.titre} rows={3} maxLength={4000} value={arts[i]} onChange={(e) => setArts((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
        </div>
      ))}
      <div className="bloc-article">
        <div className="bloc-article-entete"><span className="titre-article">Clauses particulières (facultatif)</span></div>
        <textarea name="clauses" aria-label="Clauses particulières" rows={3} maxLength={4000} defaultValue={clauses} placeholder="Texte libre, ex. : précisions sur les horaires ou les avantages." />
      </div>
      <fieldset className="clauses-sup">
        <legend>{`Clauses supplémentaires (${sup.length})`}</legend>
        <p className="discret">Chaque clause devient un article numéroté du contrat. Les modèles sont indicatifs : adaptez-les et faites-les valider (non-concurrence : contrepartie financière obligatoire).</p>
        {sup.map((c, i) => (
          <div className="clause-sup" key={i}>
            <div className="clause-sup-entete">
              <label>Titre de la clause<input name="clauseTitre" value={c.titre} maxLength={120} required onChange={(e) => majSup(i, "titre", e.target.value)} /></label>
              <button type="button" className="secondaire petit" onClick={() => setSup((l) => l.filter((_, j) => j !== i))} aria-label={`Retirer la clause ${c.titre || i + 1}`}>Retirer</button>
            </div>
            <label>Texte<textarea name="clauseTexte" rows={3} maxLength={4000} value={c.texte} required onChange={(e) => majSup(i, "texte", e.target.value)} /></label>
          </div>
        ))}
        <div className="boutons ajout-clause">
          <button type="button" className="secondaire" onClick={() => setSup((l) => [...l, { titre: "", texte: "" }])}>＋ Ajouter une clause</button>
          <select ref={choix} aria-label="Ajouter une clause à partir d'un modèle" defaultValue="" onChange={ajouterModele}>
            <option value="">Ajouter un modèle de clause…</option>
            {modeles.map((m) => <option key={m.titre} value={m.titre} disabled={deja.has(m.titre)}>{m.titre}</option>)}
          </select>
        </div>
      </fieldset>
    </div>
  );
}

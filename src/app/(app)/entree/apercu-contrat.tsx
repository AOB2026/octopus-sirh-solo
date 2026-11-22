"use client";
import { useActionState, useRef, useState } from "react";
import { commenterAction } from "./actions";
import type { Etat } from "../gta-actions";

type Com = { id: string; extrait: string; texte: string; nom: string; le: string; resolu?: boolean };
type Texte = { titre: string; preambule: string; preambuleModifie?: boolean; articles: { titre: string; texte: string; modifie?: boolean }[] };

/** Surligne les extraits commentés (numérotés) dans un paragraphe. */
function Surligne({ t, coms }: { t: string; coms: (Com & { n: number })[] }) {
  const ici = coms.filter((c) => c.extrait && t.includes(c.extrait)).sort((a, b) => t.indexOf(a.extrait) - t.indexOf(b.extrait));
  const out: React.ReactNode[] = []; let pos = 0;
  for (const c of ici) {
    const i = t.indexOf(c.extrait, pos); if (i < 0) continue;
    out.push(t.slice(pos, i), <mark key={c.id} className={c.resolu ? "resolu" : undefined} title={`${c.nom} : ${c.texte}`}>{c.extrait}<sup>{c.n}</sup></mark>); pos = i + c.extrait.length;
  }
  out.push(t.slice(pos));
  return <>{out}</>;
}

/** Aperçu du contrat : sélectionnez un passage pour le commenter ; les commentaires restent surlignés. */
export function ApercuContrat({ id, texte, commentaires, peutCommenter }: { id: number; texte: Texte; commentaires: Com[]; peutCommenter: boolean }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(commenterAction, {});
  const [extrait, setExtrait] = useState("");
  const zone = useRef<HTMLDivElement>(null);
  const coms = commentaires.map((c, i) => ({ ...c, n: i + 1 }));
  const capter = () => {
    const s = window.getSelection(); const t = s?.toString().replace(/\s+/g, " ").trim() ?? "";
    if (t && s?.anchorNode && zone.current?.contains(s.anchorNode)) setExtrait(t.slice(0, 300));
  };
  return (
    <div className="apercu-contrat-cadre">
      <div className="document-contrat" ref={zone} onMouseUp={capter} onKeyUp={capter} tabIndex={0} role="document" aria-label="Aperçu du contrat de travail">
        <h3>{texte.titre}</h3>
        <p><Surligne t={texte.preambule} coms={coms} /></p>
        {texte.articles.map((a) => <section key={a.titre}><h4>{a.titre}{a.modifie && <span className="badge-modifie">rédigé à la main</span>}</h4><p><Surligne t={a.texte} coms={coms} /></p></section>)}
      </div>
      {peutCommenter && (
        <form action={action} className="carte formulaire commentaire-contrat">
          <input type="hidden" name="id" value={id} />
          <p className="discret">Surlignez un passage du contrat à la souris, puis écrivez votre commentaire.</p>
          <label>Extrait commenté<input name="extrait" value={extrait} onChange={(e) => setExtrait(e.target.value)} maxLength={300} placeholder="Sélectionnez du texte dans le contrat" /></label>
          <label>Commentaire<textarea name="texte" rows={3} required maxLength={1000} /></label>
          {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
          {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
          <button type="submit" disabled={enCours}>Ajouter le commentaire</button>
        </form>
      )}
    </div>
  );
}

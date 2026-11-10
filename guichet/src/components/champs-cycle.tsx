import { MOTIFS_CYCLE, type DonneesCycle } from "@/lib/tickets";
import type { Referentiel } from "@/lib/sirh";

const h = (n: number) => `${String(n).replace(".", ",")} h`;
/** Champs d'une demande de changement de cycle : collaborateurs du périmètre, cycle, date d'effet, motif. Listes fournies par le SIRH. */
export function ChampsCycle({ refSirh, valeurs }: { refSirh: Referentiel; valeurs?: DonneesCycle }) {
  const coches = new Set(valeurs?.collaborateurs.map((c) => c.id));
  const motifConnu = MOTIFS_CYCLE.find((m) => valeurs?.motif.startsWith(m));
  return (
    <>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontSize: ".9rem", color: "var(--discret)", fontWeight: 500, marginBottom: 5 }}>Collaborateurs concernés ({refSirh.collaborateurs.length} dans votre périmètre)</legend>
        <div className="liste-cases">
          {refSirh.collaborateurs.map((c) => (
            <label key={c.id} className="case"><input type="checkbox" name="collaborateurs" value={c.id} defaultChecked={coches.has(c.id)} /> {c.prenom} {c.nom} <span className="sous-titre" style={{ margin: 0 }}>· {c.service} · {c.contrat}{c.tauxTemps < 1 ? ` ${Math.round(c.tauxTemps * 100)} %` : ""} · cycle actuel : {c.cycle ?? "aucun"}</span></label>
          ))}
        </div>
      </fieldset>
      <div className="deux">
        <label>Cycle horaire souhaité
          <select name="codeCycle" defaultValue={valeurs?.codeCycle ?? ""} required>
            <option value="" disabled>Choisir…</option>
            {refSirh.cycles.map((c) => <option key={c.code} value={c.code}>{c.libelle} — {h(c.heures)} / semaine</option>)}
          </select>
        </label>
        <label>Date d'effet<input type="date" name="dateEffet" defaultValue={valeurs?.dateEffet ?? ""} min={undefined} required /></label>
        <label>Motif<select name="motif" defaultValue={motifConnu ?? MOTIFS_CYCLE[0]}>{MOTIFS_CYCLE.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
        <label>Précision (facultatif)<input name="precision" maxLength={120} defaultValue={motifConnu && valeurs ? valeurs.motif.slice(motifConnu.length).replace(/^ : /, "") : ""} /></label>
      </div>
      <details>
        <summary>Voir les horaires de chaque cycle</summary>
        <ul>{refSirh.cycles.map((c) => <li key={c.code}><strong>{c.libelle}</strong> ({c.code}, {h(c.heures)}) : {c.description}</li>)}</ul>
      </details>
    </>
  );
}

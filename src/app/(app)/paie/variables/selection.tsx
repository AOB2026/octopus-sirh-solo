"use client";
import { useMemo, useState } from "react";

type Salarie = { id: number; nom: string; service: string };

/** Choix des salariés : un seul, plusieurs, tout un service ou tout le monde (lot 75). */
export function SelectionSalaries({ salaries, services }: { salaries: Salarie[]; services: string[] }) {
  const [mode, setMode] = useState<"un" | "plusieurs">("un");
  const [service, setService] = useState("");
  const [q, setQ] = useState("");
  const [choisis, setChoisis] = useState<Set<number>>(new Set());
  const visibles = useMemo(() => salaries.filter((s) => (!service || s.service === service) && (!q.trim() || s.nom.toLowerCase().includes(q.trim().toLowerCase()) || String(s.id) === q.trim())), [salaries, service, q]);
  const basculer = (id: number) => setChoisis((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const tout = (oui: boolean) => setChoisis((c) => { const n = new Set(c); for (const s of visibles) if (oui) n.add(s.id); else n.delete(s.id); return n; });
  return (
    <fieldset>
      <legend>Salarié(s) concerné(s)</legend>
      <div className="boutons" role="radiogroup" aria-label="Mode de saisie">
        <label className="case"><input type="radio" name="mode" value="un" checked={mode === "un"} onChange={() => setMode("un")} /> Un salarié</label>
        <label className="case"><input type="radio" name="mode" value="plusieurs" checked={mode === "plusieurs"} onChange={() => setMode("plusieurs")} /> Saisie en masse</label>
      </div>
      {mode === "un" ? (
        <label>Salarié<select name="ids" required defaultValue="">
          <option value="" disabled>Choisir…</option>
          {salaries.map((s) => <option key={s.id} value={s.id}>{s.nom} · {s.service} · {s.id}</option>)}
        </select></label>
      ) : (
        <>
          <div className="deux-colonnes">
            <label>Service<select value={service} onChange={(e) => setService(e.target.value)}><option value="">Tous les services</option>{services.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label>Rechercher<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou matricule" /></label>
          </div>
          <p className="boutons">
            <button type="button" className="secondaire" onClick={() => tout(true)}>{`Cocher les ${visibles.length} affichés`}</button>
            <button type="button" className="secondaire" onClick={() => tout(false)}>Décocher les affichés</button>
            <span className="discret" role="status">{`${choisis.size} salarié(s) sélectionné(s)`}</span>
          </p>
          <div className="selection-salaries">
            {visibles.map((s) => <label key={s.id}><input type="checkbox" checked={choisis.has(s.id)} onChange={() => basculer(s.id)} /> {s.nom} <span className="discret">{s.service} · {s.id}</span></label>)}
          </div>
          {[...choisis].map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
        </>
      )}
    </fieldset>
  );
}

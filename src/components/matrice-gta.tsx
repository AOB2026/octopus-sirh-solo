"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Changement, LigneMatrice, Previsualisation } from "@/lib/gta-masse-db";
import { appliquerMasseAction, importerXlsxMasseAction, previsualiserMasseAction } from "@/app/(app)/gta-masse-actions";

/**
 * Matrice de saisie en masse GTA (lot 39) : lignes = salariés, colonnes = jours.
 * Clavier (flèches, Entrée), copier-coller depuis Excel (bloc de cellules), glisser-déposer d'une valeur, recopie vers la droite
 * ou vers le bas, remplissage d'une sélection (jours de la semaine, jours travaillés, durée planifiée), annulation et rétablissement,
 * prévisualisation obligatoire avant enregistrement, import XLSX. La couleur est toujours doublée d'un code court et d'une infobulle.
 */
type Props = { mode: string; code: string; editable: boolean; dates: string[]; lignes: LigneMatrice[]; aide: string; unite: string };
const cle = (id: number, d: string) => `${id}|${d}`;
const JOURS = ["L", "M", "M", "J", "V", "S", "D"];
const dowLundi = (d: string) => (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7;

export function MatriceGta({ mode, code, editable, dates, lignes, aide, unite }: Props) {
  const router = useRouter();
  const initial = useMemo(() => Object.fromEntries(lignes.flatMap((l) => dates.map((d) => [cle(l.id, d), l.cellules[d]?.valeur ?? ""]))), [lignes, dates]);
  const [val, setVal] = useState<Record<string, string>>(initial);
  const [pile, setPile] = useState<Record<string, string>[]>([]), [refaire, setRefaire] = useState<Record<string, string>[]>([]);
  const [focus, setFocus] = useState<{ l: number; c: number }>({ l: 0, c: 0 });
  const [selection, setSelection] = useState<Set<number>>(new Set(lignes.map((l) => l.id)));
  const [previsu, setPrevisu] = useState<Previsualisation | null>(null), [message, setMessage] = useState<{ ok?: string; erreur?: string }>({});
  const [enCours, demarrer] = useTransition();
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  const verrou = (i: number, d: string) => lignes[i].cellules[d]?.verrou;
  const modifier = (maj: Record<string, string>) => { setPile((p) => [...p.slice(-49), val]); setRefaire([]); setVal((v) => ({ ...v, ...maj })); setPrevisu(null); };
  const changements: Changement[] = useMemo(() => Object.entries(val).filter(([k, v]) => v.trim() !== (initial[k] ?? "").trim() && v.trim() !== "").map(([k, v]) => { const [id, date] = k.split("|"); return { id: Number(id), date, valeur: v }; }), [val, initial]);
  const aller = (l: number, c: number) => { const L = Math.max(0, Math.min(lignes.length - 1, l)), C = Math.max(0, Math.min(dates.length - 1, c)); setFocus({ l: L, c: C }); refs.current[cle(lignes[L].id, dates[C])]?.focus(); };
  const coller = (e: React.ClipboardEvent, l: number, c: number) => {
    const t = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(t.trim())) return;
    e.preventDefault();
    const maj: Record<string, string> = {};
    t.replace(/\r/g, "").split("\n").filter((x, i, a) => x !== "" || i < a.length - 1).forEach((ligne, i) => ligne.split("\t").forEach((v, j) => { const L = l + i, C = c + j; if (L < lignes.length && C < dates.length && !verrou(L, dates[C])) maj[cle(lignes[L].id, dates[C])] = v.trim(); }));
    modifier(maj);
  };
  const recopier = (sens: "droite" | "bas") => {
    const v = val[cle(lignes[focus.l].id, dates[focus.c])] ?? "", maj: Record<string, string> = {};
    if (sens === "droite") for (let c = focus.c + 1; c < dates.length; c++) { if (!verrou(focus.l, dates[c])) maj[cle(lignes[focus.l].id, dates[c])] = v; }
    else for (let l = focus.l + 1; l < lignes.length; l++) { if (!verrou(l, dates[focus.c])) maj[cle(lignes[l].id, dates[focus.c])] = v; }
    modifier(maj);
  };
  const [remp, setRemp] = useState({ valeur: "", jours: [0, 1, 2, 3, 4, 5, 6], travailles: true, duree: false });
  const remplir = () => {
    const maj: Record<string, string> = {};
    lignes.forEach((l, i) => { if (!selection.has(l.id)) return; for (const d of dates) {
      const c = l.cellules[d];
      if (verrou(i, d) || !remp.jours.includes(dowLundi(d)) || (remp.travailles && !c?.travaille)) continue;
      const v = remp.duree ? String(Math.round((c?.plageMin ?? 0) / 60 * 100) / 100).replace(".", ",") : remp.valeur;
      if (v && v !== "0") maj[cle(l.id, d)] = v;
    } });
    modifier(maj);
    setMessage({ ok: `${Object.keys(maj).length} cellule(s) remplie(s) : prévisualisez avant d'enregistrer.` });
  };
  const previsualiser = () => demarrer(async () => { setMessage({}); const r = await previsualiserMasseAction(mode, code, changements); if (r.erreur) setMessage({ erreur: r.erreur }); else setPrevisu(r.previsu!); });
  const [commentaire, setCommentaire] = useState("");
  const appliquer = () => demarrer(async () => { const r = await appliquerMasseAction(mode, code, changements, commentaire, `${mode}${code ? ` ${code}` : ""} : ${changements.length} cellule(s)`); if (r.erreur) setMessage({ erreur: r.erreur }); else { setMessage({ ok: r.ok }); setPrevisu(null); setPile([]); router.refresh(); } });
  const importer = (f: FormData) => demarrer(async () => { const r = await importerXlsxMasseAction(f); if (r.erreurs.length && !r.changements.length) { setMessage({ erreur: r.erreurs.join(" ") }); return; } const maj: Record<string, string> = {}; let hors = 0; for (const c of r.changements) { const k = cle(c.id, c.date); if (k in initial) maj[k] = c.valeur; else hors++; } modifier(maj); setMessage({ ok: `${Object.keys(maj).length} cellule(s) importée(s)${hors ? ` ; ${hors} hors de la matrice affichée (élargissez la période ou le périmètre)` : ""}${r.erreurs.length ? ` ; ${r.erreurs.join(" ")}` : ""}. Prévisualisez avant d'enregistrer.` }); });
  const hm = (m: number) => `${m < 0 ? "-" : ""}${Math.floor(Math.abs(m) / 60)} h ${String(Math.abs(m) % 60).padStart(2, "0")}`;

  return (
    <section aria-label="Matrice de saisie">
      {editable && <div className="actions-ligne barre-outils" role="toolbar" aria-label="Outils de saisie">
        <button type="button" className="secondaire" onClick={() => recopier("droite")}>Recopier vers la droite</button>
        <button type="button" className="secondaire" onClick={() => recopier("bas")}>Recopier vers le bas</button>
        <button type="button" className="secondaire" disabled={!pile.length} onClick={() => { setRefaire((r) => [val, ...r]); setVal(pile[pile.length - 1]); setPile((p) => p.slice(0, -1)); setPrevisu(null); }}>Annuler la dernière action</button>
        <button type="button" className="secondaire" disabled={!refaire.length} onClick={() => { setPile((p) => [...p, val]); setVal(refaire[0]); setRefaire((r) => r.slice(1)); }}>Rétablir</button>
        <button type="button" className="secondaire" onClick={() => modifier(Object.fromEntries(Object.keys(val).filter((k) => selection.has(Number(k.split("|")[0]))).map((k) => [k, initial[k] ?? ""])))}>Effacer les saisies des lignes cochées</button>
      </div>}
      <p className="sous-titre">{aide} {editable ? "Flèches et Entrée pour se déplacer ; collez un bloc copié depuis Excel dans une cellule ; glissez une cellule sur une autre pour recopier sa valeur." : "Mode en consultation."}</p>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Matrice salariés × jours (défilement horizontal possible)">
        <table className="matrice-gta">
          <thead><tr><th className="nom">{editable && <input type="checkbox" aria-label="Tout sélectionner" checked={selection.size === lignes.length} onChange={(e) => setSelection(new Set(e.target.checked ? lignes.map((l) => l.id) : []))} />} Salarié</th>
            {dates.map((d) => <th key={d} scope="col">{JOURS[dowLundi(d)]}<br />{d.slice(8)}/{d.slice(5, 7)}</th>)}</tr></thead>
          <tbody>{lignes.map((l, i) => <tr key={l.id}>
            <th scope="row" className="nom">{editable && <input type="checkbox" aria-label={`Sélectionner ${l.nom}`} checked={selection.has(l.id)} onChange={(e) => { const s = new Set(selection); if (e.target.checked) s.add(l.id); else s.delete(l.id); setSelection(s); }} />} <a href={`/gta/journee?c=${l.id}&d=${dates[0]}`}>{l.nom}</a> <span className="sous-titre">{l.service}{l.etablissement ? ` · ${l.etablissement}` : ""}{l.manager ? ` · ${l.manager}` : ""}</span></th>
            {dates.map((d, j) => { const c = l.cellules[d], k = cle(l.id, d), modif = (val[k] ?? "") !== (initial[k] ?? ""); return (
              <td key={d} title={c.titre}>
                {editable && !c.verrou
                  ? <input ref={(el) => { refs.current[k] = el; }} className={`cel ${c.classe}${modif ? " cel-modifiee" : ""}`} value={val[k] ?? ""} aria-label={c.titre} size={mode === "badgeages" ? 14 : mode === "horaires" ? 11 : 5}
                      draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", val[k] ?? "")} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); modifier({ [k]: e.dataTransfer.getData("text/plain") }); }}
                      onFocus={() => setFocus({ l: i, c: j })} onChange={(e) => modifier({ [k]: e.target.value })} onPaste={(e) => coller(e, i, j)}
                      onKeyDown={(e) => { if (e.key === "ArrowRight" && (e.currentTarget.selectionStart ?? 0) >= e.currentTarget.value.length) { e.preventDefault(); aller(i, j + 1); } else if (e.key === "ArrowLeft" && (e.currentTarget.selectionStart ?? 0) === 0) { e.preventDefault(); aller(i, j - 1); } else if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); aller(i + 1, j); } else if (e.key === "ArrowUp") { e.preventDefault(); aller(i - 1, j); } }} />
                  : <span className={`cel ${c.classe}`}>{c.code || "·"}{c.verrou && editable ? " 🔒" : ""}<span className="sr-only"> {c.titre}</span></span>}
              </td>); })}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="cal-legende">
        <span><span className="cel cel-valide">V</span> journée validée</span><span><span className="cel cel-cp">CP</span> congé payé</span><span><span className="cel cel-rtt">RTT</span> RTT</span>
        <span><span className="cel cel-anomalie">ANO</span> anomalie</span><span><span className="cel cel-bloquante">BLQ</span> anomalie bloquante</span><span><span className="cel cel-repos">RE</span> repos</span>
        <span><span className="cel cel-avalider">?</span> à valider</span><span><span className="cel cel-vide">·</span> non renseignée</span><span>🔒 verrouillée (validée)</span>
      </p>

      {editable && <>
        <details className="carte"><summary>Remplir les lignes cochées sur la période (saisie par période)</summary>
          <div className="deux-colonnes">
            <label>Valeur<input value={remp.valeur} onChange={(e) => setRemp({ ...remp, valeur: e.target.value })} placeholder={mode === "horaires" ? "09:00-17:30/30" : mode === "badgeages" ? "09:00-12:30,13:00-17:30" : `quantité (${unite})`} /></label>
            {mode === "variables" && unite === "h" && <label className="case"><input type="checkbox" checked={remp.duree} onChange={(e) => setRemp({ ...remp, duree: e.target.checked })} /> Proposer la durée planifiée du jour</label>}
            <label className="case"><input type="checkbox" checked={remp.travailles} onChange={(e) => setRemp({ ...remp, travailles: e.target.checked })} /> Jours travaillés (planifiés) seulement</label>
          </div>
          <fieldset><legend>Jours de la semaine</legend>{["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].map((n, i) => <label key={n} className="case"><input type="checkbox" checked={remp.jours.includes(i)} onChange={(e) => setRemp({ ...remp, jours: e.target.checked ? [...remp.jours, i] : remp.jours.filter((x) => x !== i) })} /> {n}</label>)}</fieldset>
          <button type="button" onClick={remplir}>Remplir</button>
        </details>
        <details className="carte"><summary>Importer un fichier Excel (format de l&apos;export)</summary>
          <form action={importer}><label>Fichier XLSX<input type="file" name="fichier" accept=".xlsx" required /></label><button type="submit" className="secondaire">Charger dans la matrice</button></form>
        </details>
        <p role="status">{changements.length} cellule(s) modifiée(s).</p>
        <button type="button" onClick={previsualiser} disabled={!changements.length || enCours}>{enCours ? "Calcul en cours…" : "Prévisualiser avant enregistrement"}</button>
      </>}
      {message.erreur && <p className="erreur" role="alert">{message.erreur}</p>}
      {message.ok && <p className="succes" role="status">{message.ok}</p>}

      {previsu && <section className="carte previsu-masse" aria-labelledby="t-previsu">
        <h2 id="t-previsu">Confirmation de la saisie en masse</h2>
        <section className="grille">
          {([["Salariés concernés", previsu.salaries], ["Journées concernées", previsu.jours], ["Cellules modifiées", previsu.cellules], ["Ajouts", previsu.ajouts], ["Remplacements", previsu.remplacements], ["Cellules en erreur (écartées)", previsu.erreurs], ["Anomalies potentielles", previsu.anomalies]] as [string, number][]).map(([l, v]) => <div key={l} className={`kpi ${l.startsWith("Cellules en erreur") && v ? "erreur" : l.startsWith("Anomalies") && v ? "alerte" : ""}`}><div className="kpi-valeur">{v}</div><div className="kpi-libelle">{l}</div></div>)}
        </section>
        <p>Compteurs du périmètre : temps validé {hm(previsu.compteurs.valideAvant)} → <strong>{hm(previsu.compteurs.valideApres)}</strong> ; heures supplémentaires et complémentaires {hm(previsu.compteurs.hsAvant)} → <strong>{hm(previsu.compteurs.hsApres)}</strong>.</p>
        {previsu.paie.length > 0 && <p>Variables de paie générées : {previsu.paie.map((p) => `${p.libelle} ${p.avant.toLocaleString("fr-FR")} → ${p.apres.toLocaleString("fr-FR")}`).join(" ; ")}.</p>}
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Détail des cellules (défilement horizontal possible)">
          <table><thead><tr><th>Salarié</th><th>Date</th><th>Ancienne valeur</th><th>Nouvelle valeur</th><th>Effet sur le temps validé</th><th>Contrôles</th></tr></thead>
            <tbody>{previsu.lignes.slice(0, 300).map((x, i) => <tr key={i}><td>{x.nom}</td><td>{x.date.split("-").reverse().join("/")}</td><td>{x.ancien || "—"}</td><td>{x.nouveau}</td><td>{x.erreur ? "" : hm(x.deltaValide)}</td><td>{x.erreur ? <span className="ecart-negatif">{x.erreur}</span> : x.anomalies.join(" ; ") || "OK"}</td></tr>)}</tbody></table>
        </div>
        <label>Commentaire collectif (obligatoire, enregistré sur chaque ligne)<input value={commentaire} onChange={(e) => setCommentaire(e.target.value)} /></label>
        <div className="actions-ligne"><button type="button" onClick={appliquer} disabled={enCours || commentaire.trim().length < 3}>Confirmer et enregistrer</button><button type="button" className="secondaire" onClick={() => setPrevisu(null)}>Revenir à la saisie</button></div>
      </section>}
    </section>
  );
}

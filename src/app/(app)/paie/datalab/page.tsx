import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { listerPeriodes } from "@/lib/paie-db";
import { libelleMois } from "@/lib/paie";
import { AGREGATS, FONCTIONS, LIMITE_MAX, OPERATEURS, REQUETES_TYPES, VUES, definitionDepuisParams, paramsDepuisDefinition, vue as trouverVue, type Definition } from "@/lib/datalab";
import { executerRequete, historiqueExecutions, lireRequete, listerRequetes } from "@/lib/datalab-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { enregistrerRequeteAction, supprimerRequeteAction } from "../../paie-pilotage-actions";
import { TableurPaie } from "./tableur";

export const dynamic = "force-dynamic";
type SP = Record<string, string | string[] | undefined>;
const versParams = (sp: SP) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) u.append(k, x); return u; };
const fmt = (v: string | number | null) => (v === null ? "" : typeof v === "number" ? v.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : v);

export default async function DataLab({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await exigerRole("RH_ADMIN");
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const sp = await searchParams, u = versParams(sp), db = await getDb();
  const periodes = (await listerPeriodes(db)).filter((p) => p.moteur === "complet");
  const [ra, rm] = (await getDateReference(db)).date.split("-").map(Number);
  const defaut = (periodes.find((p) => p.annee === ra && p.mois === rm) ?? periodes[0])?.id ?? null;
  const enregistrees = await listerRequetes(db, a);
  const avance = u.get("mode") === "avance" || u.has("requete") || u.has("type") || u.has("run");
  if (!avance) return (
    <main className="page-large">
      <h1>DataLab Paie</h1>
      <p className="sous-titre">Le tableau de paie comme dans Excel : une ligne par salarié, une colonne par rubrique. Choisissez les familles ou les rubriques à afficher, cliquez sur un titre de colonne pour trier, exportez le résultat. Lecture seule, aucune donnée bancaire.</p>
      <nav className="sous-onglets" aria-label="Modes du DataLab"><Link href="/paie/datalab" aria-current="page">Tableur</Link><Link href="/paie/datalab?mode=avance">Mode avancé (requêtes, formules, regroupements)</Link></nav>
      <TableurPaie db={db} a={a} periodes={periodes} u={u} />
      {enregistrees.length > 0 && <>
        <h2>Requêtes enregistrées</h2>
        <ul className="liste-simple">{enregistrees.map((q) => <li key={q.id}><Link href={`/paie/datalab?requete=${q.id}`}>{q.nom}</Link>{q.partagee && <> <span className="badge bleu">Partagée</span></>} <span className="sous-titre">{q.moi ? "Moi" : q.proprietaire}</span></li>)}</ul>
      </>}
    </main>
  );
  const idReq = Number(u.get("requete")) || null, req = idReq ? await lireRequete(db, a, idReq) : null;
  const type = REQUETES_TYPES.find((r) => r.id === u.get("type"));
  let d: Definition = req ? { ...(req.definition as Definition) } : type ? { ...type.def, periodes: [] } : definitionDepuisParams(u, defaut);
  if (!d.periodes.length && defaut) d = { ...d, periodes: [defaut] };
  if ((req || type) && u.getAll("p").length) d = { ...d, periodes: u.getAll("p").map(Number) };
  const lancer = !!(req || type || u.get("run"));
  const res = lancer ? await executerRequete(db, a, d, { idRequete: req?.id ?? null }) : null;
  const v = trouverVue(d.vue) ?? VUES[1];
  const champsCalc = d.formule?.expression ? [...v.champs, { cle: d.formule.nom, libelle: `${d.formule.nom} (calculé)`, type: "nombre" as const }] : v.champs;
  const historique = await historiqueExecutions(db, a, 15);
  const lienType = (id: string) => `/paie/datalab?type=${id}${defaut ? `&p=${d.periodes.join("&p=")}` : ""}`;
  const r = res && res.ok ? res.resultat : null;
  const nb = r?.colonnes.filter((c) => c.type === "nombre" && !d.groupe.includes(c.cle)) ?? [];
  const graphe = r && d.groupe.length === 1 && nb.length ? { cle: nb[0].cle, libelle: nb[0].libelle, max: Math.max(...r.lignes.map((l) => Math.abs(Number(l[nb[0].cle]) || 0)), 1) } : null;
  const pivot = r && d.groupe.length === 2 && nb.length ? (() => {
    const [g1, g2] = d.groupe, cols = [...new Set(r.lignes.map((l) => String(l[g2] ?? "")))].sort(), rows = [...new Set(r.lignes.map((l) => String(l[g1] ?? "")))];
    const val = (x: string, y: string) => r.lignes.find((l) => String(l[g1] ?? "") === x && String(l[g2] ?? "") === y)?.[nb[0].cle] ?? null;
    return { g1, g2, cols, rows, val };
  })() : null;
  return (
    <main>
      <h1>DataLab Paie</h1>
      <nav className="sous-onglets" aria-label="Modes du DataLab"><Link href="/paie/datalab">Tableur</Link><Link href="/paie/datalab?mode=avance" aria-current="page">Mode avancé (requêtes, formules, regroupements)</Link></nav>
      <p className="sous-titre">Tableur de contrôle en lecture seule : vues autorisées uniquement (aucun accès direct à la base, aucun SQL), {LIMITE_MAX.toLocaleString("fr-FR")} lignes au plus, calcul limité à 3 secondes, coordonnées bancaires et numéro de Sécurité sociale jamais exposés. Chaque exécution et chaque export sont journalisés.</p>

      <h2>Requêtes de contrôle prêtes à l'emploi</h2>
      <ul className="liste-simple colonnes-2">{REQUETES_TYPES.map((t) => <li key={t.id}><Link href={lienType(t.id)}>{t.nom}</Link> <span className="sous-titre">{t.description}</span></li>)}</ul>
      {enregistrees.length > 0 && <>
        <h2>Requêtes enregistrées</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Requêtes enregistrées (défilement horizontal possible)">
          <table>
            <thead><tr><th>Requête</th><th>Propriétaire</th><th>Version</th><th>Dernière exécution</th><th>Résultat</th></tr></thead>
            <tbody>{enregistrees.map((q) => <tr key={q.id}><td><Link href={`/paie/datalab?requete=${q.id}`}>{q.nom}</Link>{q.partagee && <> <span className="badge bleu">Partagée</span></>}{q.description && <><br /><span className="sous-titre">{q.description}</span></>}</td><td>{q.moi ? "Moi" : q.proprietaire}</td><td>{q.version}</td><td>{q.derniereExecution?.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) ?? "—"}{q.dureeMs !== null ? ` · ${q.dureeMs} ms` : ""}</td><td>{q.resultatControle ?? ""}</td></tr>)}</tbody>
          </table>
        </div>
      </>}

      <h2>Constructeur de requête{req ? ` : ${req.nom}` : type ? ` : ${type.nom}` : ""}</h2>
      <form method="get" className="carte formulaire">
        <input type="hidden" name="run" value="1" />
        <div className="panneau-requete">
          <label>Vue<select name="vue" defaultValue={d.vue}>{VUES.map((x) => <option key={x.id} value={x.id}>{x.libelle}</option>)}</select></label>
          <fieldset><legend>Périodes</legend>{periodes.length ? periodes.slice(0, 24).map((p) => <label key={p.id} className="case"><input type="checkbox" name="p" value={p.id} defaultChecked={d.periodes.includes(p.id)} /> {libelleMois(p.annee, p.mois)}{p.statut === "validee" ? "" : " (provisoire)"}</label>) : <p className="sous-titre">Aucune période de paie complète.</p>}</fieldset>
          <label>Lignes au plus<input name="lim" inputMode="numeric" defaultValue={d.limite} /></label>
        </div>
        <p className="sous-titre">{v.description} Après un changement de vue, cliquez sur « Exécuter » pour afficher ses champs.</p>
        <fieldset><legend>Champs affichés (aucun coché = tous)</legend>
          <div className="colonnes-cases">{champsCalc.map((c) => <label key={c.cle} className="case"><input type="checkbox" name="ch" value={c.cle} defaultChecked={d.champs.includes(c.cle)} /> {c.libelle}</label>)}</div>
        </fieldset>
        <fieldset><legend>Colonne calculée (facultative)</legend>
          <div className="deux-colonnes">
            <label>Nom<input name="fn" defaultValue={d.formule?.nom ?? "calcul"} pattern="[a-z][a-z0-9_]{1,30}" /></label>
            <label>Formule<input name="fe" defaultValue={d.formule?.expression ?? ""} placeholder="ex. PERCENT_CHANGE(brut, PREVIOUS_MONTH(brut))" /></label>
          </div>
          <p className="sous-titre">Champs de la vue (codes ci-dessous), nombres, "textes", + - * /, = &lt;&gt; &lt; &lt;= &gt; &gt;=, et les fonctions {FONCTIONS.join(", ")}. Codes : {v.champs.map((c) => c.cle).join(", ")}.</p>
        </fieldset>
        <fieldset><legend>Filtres</legend>
          {[0, 1, 2].map((i) => { const f = d.filtres[i]; return (
            <div className="deux-colonnes" key={i}>
              <label>Champ<select name={`f${i}c`} defaultValue={f?.champ ?? ""}><option value="">—</option>{champsCalc.map((c) => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}</select></label>
              <label>Condition<select name={`f${i}o`} defaultValue={f?.op ?? "="}>{Object.entries(OPERATEURS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Valeur<input name={`f${i}v`} defaultValue={f?.valeur ?? ""} /></label>
            </div>); })}
        </fieldset>
        <fieldset><legend>Regroupement et agrégations (tableau croisé avec deux regroupements)</legend>
          <div className="deux-colonnes">{[0, 1, 2].map((i) => <label key={i}>Regrouper par {i + 1}<select name="g" defaultValue={d.groupe[i] ?? ""}><option value="">—</option>{champsCalc.map((c) => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}</select></label>)}</div>
          {[0, 1, 2].map((i) => { const x = d.agregations[i]; return (
            <div className="deux-colonnes" key={i}>
              <label>Agrégation {i + 1}<select name={`a${i}f`} defaultValue={x?.fn ?? ""}><option value="">—</option>{Object.entries(AGREGATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Sur le champ<select name={`a${i}c`} defaultValue={x?.champ ?? ""}><option value="">—</option>{champsCalc.filter((c) => c.type === "nombre").map((c) => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}</select></label>
            </div>); })}
        </fieldset>
        <div className="deux-colonnes">
          <label>Trier par (code du champ ou de l'agrégat, ex. sum_brut)<input name="tri" defaultValue={d.tri?.champ ?? ""} /></label>
          <label>Sens<select name="sens" defaultValue={d.tri?.sens ?? "asc"}><option value="asc">Croissant</option><option value="desc">Décroissant</option></select></label>
        </div>
        <button type="submit">Exécuter</button>
      </form>

      {res && !res.ok && <p className="erreur" role="alert">{res.erreur}</p>}
      {r && <>
        <h2>Résultat</h2>
        <p className="sous-titre" role="status">{r.total.toLocaleString("fr-FR")} ligne{r.total > 1 ? "s" : ""}{r.tronque ? ` (${r.lignes.length} affichées : augmentez la limite ou filtrez)` : ""} · {r.dureeMs} ms · <a href={`/api/paie/datalab/export?${paramsDepuisDefinition(d).toString()}${req ? `&requete=${req.id}` : ""}`}>Exporter en Excel</a></p>
        {graphe && <figure className="graphe-barres" aria-label={`Graphique : ${graphe.libelle}`}>
          {r.lignes.slice(0, 30).map((l, i) => <div key={i} className="barre-ligne"><span className="barre-libelle">{fmt(l[d.groupe[0]])}</span><span className="barre" style={{ width: `${Math.round((Math.abs(Number(l[graphe.cle]) || 0) / graphe.max) * 100)}%` }} /><span className="barre-valeur">{fmt(l[graphe.cle])}</span></div>)}
          <figcaption>{graphe.libelle}</figcaption>
        </figure>}
        {pivot && <>
          <h3>Tableau croisé : {nb[0].libelle}</h3>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau croisé (défilement horizontal possible)">
            <table><thead><tr><th>{champsCalc.find((c) => c.cle === pivot.g1)?.libelle ?? pivot.g1} \ {champsCalc.find((c) => c.cle === pivot.g2)?.libelle ?? pivot.g2}</th>{pivot.cols.map((c) => <th key={c}>{fmt(c)}</th>)}</tr></thead>
              <tbody>{pivot.rows.map((x) => <tr key={x}><th scope="row">{fmt(x)}</th>{pivot.cols.map((y) => <td key={y}>{fmt(pivot.val(x, y) as number | null)}</td>)}</tr>)}</tbody></table>
          </div>
        </>}
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Résultat de la requête (défilement horizontal possible)">
          <table>
            <thead><tr>{r.colonnes.map((c) => <th key={c.cle}>{c.libelle}</th>)}</tr></thead>
            <tbody>{r.lignes.map((l, i) => <tr key={i}>{r.colonnes.map((c) => <td key={c.cle}>{c.cle === "matricule" && typeof l[c.cle] === "number" ? <Link href={`/collaborateurs/${l[c.cle]}`}>{l[c.cle]}</Link> : fmt(l[c.cle])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </>}

      <h2>{req?.moi ? "Mettre à jour la requête" : "Enregistrer cette requête"}</h2>
      <FormulaireAction action={enregistrerRequeteAction} bouton={req?.moi ? `Enregistrer la version ${req.version + 1}` : "Enregistrer"}>
        <input type="hidden" name="definition" value={JSON.stringify(d)} />
        {req?.moi && <input type="hidden" name="id" value={req.id} />}
        <div className="deux-colonnes">
          <label>Nom<input name="nom" required maxLength={120} defaultValue={req?.nom ?? type?.nom ?? ""} /></label>
          <label>Description<input name="description" maxLength={300} defaultValue={req?.description ?? type?.description ?? ""} /></label>
        </div>
        <label className="case"><input type="checkbox" name="partagee" defaultChecked={req?.partagee ?? false} /> Partager avec les autres RH (lecture et exécution)</label>
      </FormulaireAction>
      {req?.moi && <FormulaireAction action={supprimerRequeteAction} bouton="Supprimer la requête" secondaire className="carte formulaire compact"><input type="hidden" name="id" value={req.id} /></FormulaireAction>}

      <h2>Journal des exécutions</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Journal des exécutions (défilement horizontal possible)">
        <table>
          <thead><tr><th>Date</th><th>Utilisateur</th><th>Vue</th><th>Lignes</th><th>Durée</th><th>Type</th></tr></thead>
          <tbody>{historique.map((h) => <tr key={h.x.id}><td>{h.x.creeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "medium" })}</td><td>{h.email}</td><td>{trouverVue((h.x.definition as Definition).vue)?.libelle}</td><td>{h.x.nbLignes}</td><td>{h.x.dureeMs} ms</td><td>{h.x.export ? <span className="badge orange">Export</span> : "Consultation"}</td></tr>)}</tbody>
        </table>
      </div>
    </main>
  );
}

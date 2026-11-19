import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { listerPeriodes } from "@/lib/paie-db";
import { libelleMois } from "@/lib/paie";
import { getParamReg } from "@/lib/paie-reg-db";
import { SEUILS_DEFAUT, LIBELLE_CATEGORIE, type Categorie } from "@/lib/paie-reglementaire";
import { listerAnomalies, syntheseAnomalies, syntheseParControle, clesRecurrentes, STATUTS_ANOMALIE, type StatutAnomalie } from "@/lib/anomalies-paie-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { actionGroupeeAnomaliesAction, anomalieAction, controlesDatalabAction, seuilsAction, synchroniserAnomaliesAction } from "../../paie-pilotage-actions";

export const dynamic = "force-dynamic";
const COUL: Record<string, string> = { ouverte: "rouge", en_cours: "orange", corrigee: "bleu", justifiee: "vert", disparue: "gris" };
const frH = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "");
const v = (x: number | undefined) => (x === undefined ? "" : String(x).replace(".", ","));

export default async function Anomalies({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerRole("RH_ADMIN");
  const sp = await searchParams, db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const periodes = (await listerPeriodes(db)).filter((p) => p.moteur === "complet");
  const per = periodes.find((p) => p.id === Number(sp.periode)) ?? periodes.find((p) => p.statut === "en_cours") ?? periodes[0];
  const param = await getParamReg(db);
  const S = { ...SEUILS_DEFAUT, heuresSupMax: param.heuresSup.contingent / 4, ...(param.controles ?? {}) };
  const liste = per ? await listerAnomalies(db, a, { idPeriode: per.id, statut: sp.statut || undefined, priorite: sp.priorite || undefined, controle: sp.controle || undefined, q: sp.q, aTraiter: sp.statut ? false : sp.tout !== "1" }) : [];
  const syn = per ? await syntheseAnomalies(db, per.id) : null;
  const codes = [...new Set(liste.map((x) => x.controle))].sort();
  const parControle = per ? await syntheseParControle(db, per.id) : [];
  const recurrentes = per ? await clesRecurrentes(db, per.id) : new Set<string>();
  const lien = (o: Record<string, string>) => `/paie/anomalies?${new URLSearchParams({ periode: String(per?.id ?? ""), ...o })}`;
  const enCours = per?.statut === "en_cours";
  return (
    <main>
      <p><Link href="/paie">← Paie</Link> · <Link href="/paie/regles">Référentiel des règles</Link> · <Link href="/paie/datalab">DataLab Paie</Link></p>
      <h1>Centre d'anomalies de paie</h1>
      {!per ? <p className="sous-titre">Aucune période de paie complète : ouvrez une période depuis la page Paie.</p> : <>
        <form className="filtres" method="get">
          <label>Période<select name="periode" defaultValue={per.id}>{periodes.map((p) => <option key={p.id} value={p.id}>{libelleMois(p.annee, p.mois)}{p.statut === "validee" ? " (validée)" : ""}</option>)}</select></label>
          <label>Recherche<input name="q" defaultValue={sp.q} /></label>
          <label>Priorité<select name="priorite" defaultValue={sp.priorite ?? ""}><option value="">Toutes</option><option value="bloquant">Bloquant</option><option value="alerte">Alerte</option></select></label>
          <label>Statut<select name="statut" defaultValue={sp.statut ?? ""}><option value="">À traiter</option>{Object.entries(STATUTS_ANOMALIE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Contrôle<select name="controle" defaultValue={sp.controle ?? ""}><option value="">Tous</option>{codes.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="case"><input type="checkbox" name="tout" value="1" defaultChecked={sp.tout === "1"} /> Inclure les anomalies traitées</label>
          <button type="submit" className="secondaire">Afficher</button>
        </form>
        {syn && <div className="grille">
          <div className={`kpi ${syn.bloquant ? "erreur" : "ok"}`}><div className="kpi-valeur">{syn.bloquant}</div><div className="kpi-libelle">Bloquantes à traiter</div></div>
          <div className={`kpi ${syn.alerte ? "alerte" : "ok"}`}><div className="kpi-valeur">{syn.alerte}</div><div className="kpi-libelle">Alertes à traiter</div></div>
          <div className="kpi ok"><div className="kpi-valeur">{syn.justifiee}</div><div className="kpi-libelle">Justifiées</div></div>
        </div>}
        <div className="actions-ligne">
          {enCours && <FormulaireAction action={synchroniserAnomaliesAction} bouton="Exécuter les contrôles" className="carte formulaire compact"><input type="hidden" name="idPeriode" value={per.id} /><p className="sous-titre">Recalcule la période et met à jour les anomalies (les anomalies corrigées qui ne sont plus détectées sont résolues).</p></FormulaireAction>}
          {enCours && <FormulaireAction action={controlesDatalabAction} bouton="Exécuter les contrôles DataLab" secondaire className="carte formulaire compact"><input type="hidden" name="idPeriode" value={per.id} /><p className="sous-titre">Lance les requêtes de contrôle du DataLab (minima, variations, primes inhabituelles, absences GTA non reprises…) et ajoute leurs résultats ici (codes DL_).</p></FormulaireAction>}
          <p><a href={`/api/paie/anomalies?periode=${per.id}`}>Exporter les anomalies (CSV)</a> · <Link href={`/paie/${per.id}`}>Préparer la période</Link></p>
        </div>
        {!enCours && <p className="sous-titre">Période validée : anomalies figées à la date de validation (preuve de contrôle).</p>}
        {parControle.length > 0 && <details className="carte" open={!sp.controle}><summary>Synthèse par contrôle ({parControle.length})</summary>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Synthèse par contrôle"><table>
            <thead><tr><th>Contrôle</th><th>À traiter</th><th>dont bloquantes</th><th>Justifiées</th><th>Total</th></tr></thead>
            <tbody>{parControle.map((c) => <tr key={c.controle}><td><Link href={lien({ controle: c.controle, tout: "1" })}><code>{c.controle}</code></Link> {c.libelle}</td><td>{c.aTraiter}</td><td>{c.bloquant ? <span className="badge rouge">{c.bloquant}</span> : 0}</td><td>{c.justifiees}</td><td>{c.total}</td></tr>)}</tbody>
          </table></div>
        </details>}
        <p className="sous-titre">{liste.length} anomalie{liste.length > 1 ? "s" : ""}{recurrentes.size > 0 && ` · ${liste.filter((x) => recurrentes.has(`${x.idCollaborateur}|${x.controle}`)).length} déjà présente(s) le mois précédent`}</p>
        {enCours && liste.length > 0 && (
          <FormulaireAction action={actionGroupeeAnomaliesAction} id="groupe-anomalies" afficherBouton={false} className="carte formulaire en-ligne action-groupee">
            <label>Action sur les anomalies cochées<select name="actionGroupe" defaultValue="prendre"><option value="prendre">Prendre en charge</option><option value="justifier">Justifier (alertes uniquement)</option></select></label>
            <label>Décision commune (pour justifier)<input name="decision" maxLength={300} /></label>
            <button type="submit">Appliquer</button>
          </FormulaireAction>
        )}
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Anomalies (défilement horizontal possible)">
          <table className="table-anomalies">
            <thead><tr>{enCours && <th><span className="sr-only">Sélection</span></th>}<th>Priorité</th><th>Salarié</th><th>Contrôle</th><th>Détecté / attendu</th><th>Statut</th><th>Suivi</th></tr></thead>
            <tbody>
              {liste.map((x) => (
                <tr key={x.id}>
                  {enCours && <td><input type="checkbox" name="ids" value={x.id} form="groupe-anomalies" defaultChecked={["ouverte", "en_cours", "corrigee"].includes(x.statut)} aria-label={`Sélectionner l'anomalie ${x.controle} de ${x.prenom} ${x.nom}`} /></td>}
                  <td><span className={`badge ${x.priorite === "bloquant" ? "rouge" : "orange"}`}>{x.priorite === "bloquant" ? "Bloquant" : "Alerte"}</span></td>
                  <td><Link href={`/paie/${per.id}/agent/${x.idCollaborateur}`}>{x.prenom} {x.nom}</Link><br /><span className="sous-titre">{x.idCollaborateur} · {x.service}</span></td>
                  <td><code>{x.controle}</code>{recurrentes.has(`${x.idCollaborateur}|${x.controle}`) && <> <span className="badge violet" title="Déjà détectée sur la période précédente">récurrente</span></>}<br />{x.libelle}</td>
                  <td>{x.valeurDetectee}{x.valeurAttendue ? <><br /><span className="sous-titre">attendu {x.valeurAttendue}</span></> : null}</td>
                  <td><span className={`badge ${COUL[x.statut] ?? "gris"}`}>{STATUTS_ANOMALIE[x.statut as StatutAnomalie] ?? x.statut}</span>{x.proprietaire && <><br /><span className="sous-titre">{x.proprietaire}</span></>}</td>
                  <td>
                    {x.decision && <p><strong>Décision :</strong> {x.decision}</p>}
                    {x.commentaire && <p><strong>Commentaire :</strong> {x.commentaire}</p>}
                    {x.justificatif && <p><strong>Justificatif :</strong> {x.justificatif}</p>}
                    {x.resoluLe && <p className="sous-titre">Résolue le {frH(x.resoluLe)}{x.resolveur ? ` par ${x.resolveur}` : ""}</p>}
                    {enCours && (
                      <details><summary>Traiter</summary>
                        <FormulaireAction action={anomalieAction} bouton="Enregistrer" className="formulaire">
                          <input type="hidden" name="id" value={x.id} />
                          <label>Action<select name="action" defaultValue={x.statut === "ouverte" ? "prendre" : x.priorite === "bloquant" ? "corriger" : "justifier"}>
                            <option value="prendre">Prendre en charge</option><option value="corriger">Déclarer corrigée</option>
                            {x.priorite !== "bloquant" && <option value="justifier">Justifier (accepter l'écart)</option>}
                            <option value="commenter">Commenter</option><option value="rouvrir">Rouvrir</option>
                          </select></label>
                          <label>Décision (obligatoire pour justifier)<input name="decision" maxLength={300} /></label>
                          <label>Commentaire<input name="commentaire" maxLength={500} /></label>
                          <label>Justificatif (référence de la pièce)<input name="justificatif" maxLength={200} /></label>
                        </FormulaireAction>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
      <h2>Seuils des contrôles</h2>
      <p className="sous-titre">Seuils généraux, puis valeurs particulières par catégorie de salariés (laisser vide pour reprendre le seuil général). Ils sont figés dans chaque période à sa validation.</p>
      <FormulaireAction action={seuilsAction} bouton="Enregistrer les seuils">
        <div className="deux-colonnes">
          <label>Variation du brut (%)<input name="variationBrutPct" inputMode="decimal" defaultValue={v(S.variationBrutPct)} /></label>
          <label>Variation du net (%)<input name="variationNetPct" inputMode="decimal" defaultValue={v(S.variationNetPct)} /></label>
          <label>Prime ponctuelle maximale (€)<input name="primeMax" inputMode="decimal" defaultValue={v(S.primeMax)} /></label>
          <label>Absence longue (jours ouvrés dans le mois)<input name="absenceLongueJours" inputMode="decimal" defaultValue={v(S.absenceLongueJours)} /></label>
          <label>Heures supplémentaires et complémentaires maximales (mois)<input name="heuresSupMax" inputMode="decimal" defaultValue={v(S.heuresSupMax)} /></label>
          <label>Dossier de paie modifié récemment (jours)<input name="dossierModifieJours" inputMode="decimal" defaultValue={v(S.dossierModifieJours)} /></label>
        </div>
        <label className="case"><input type="checkbox" name="minimaBloquants" defaultChecked={S.minimaBloquants} /> Salaire sous le minimum applicable : anomalie bloquante (les minima fictifs de démonstration restent des alertes)</label>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Seuils par catégorie (défilement horizontal possible)">
          <table>
            <thead><tr><th>Catégorie</th><th>Variation brut %</th><th>Variation net %</th><th>Prime max €</th><th>Absence longue j</th><th>Heures sup. max</th></tr></thead>
            <tbody>{(["non_cadre", "cadre", "apprenti", "stagiaire"] as Categorie[]).map((c) => (
              <tr key={c}><th scope="row">{LIBELLE_CATEGORIE[c]}</th>
                {(["variationBrutPct", "variationNetPct", "primeMax", "absenceLongueJours", "heuresSupMax"] as const).map((k) => <td key={k}><input name={`${c}_${k}`} inputMode="decimal" aria-label={`${LIBELLE_CATEGORIE[c]} : ${k}`} defaultValue={v(S.parCategorie?.[c]?.[k])} /></td>)}
              </tr>))}
            </tbody>
          </table>
        </div>
      </FormulaireAction>
    </main>
  );
}

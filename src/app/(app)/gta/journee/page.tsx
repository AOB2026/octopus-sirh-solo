import { BadgeuseVirtuelle } from "@/components/badgeuse-virtuelle";
import Link from "next/link";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { ajouterJours, frDate } from "@/lib/gta";
import { calculerTemps, droitGta, historiqueJournee, periodeCloturee, salariesGta } from "@/lib/gta-temps-db";
import { FAMILLES, NIVEAUX, VARIABLES_GTA, hm, lundi, varGta, type Niveau } from "@/lib/gta-temps";
import { FormulaireAction } from "@/components/formulaire-action";
import { GtaNav } from "@/components/gta-nav";
import { badgeageAction, consigneAction, decisionJourneeAction, planningAction, variableAction } from "../../gta-temps-actions";
import { and, eq, gte, lte } from "drizzle-orm";
import { demandesAbsence } from "@/db/schema";

export const dynamic = "force-dynamic";
const COUL_NIV: Record<Niveau, string> = { information: "bleu", avertissement: "orange", anomalie: "orange", majeure: "rouge", bloquante: "rouge" };
const STATUT_J: Record<string, [string, string]> = { a_valider: ["À valider", "orange"], valide_manager: ["Validée manager", "vert"], valide_gta: ["Validée GTA", "vert"], rejete: ["Rejetée", "rouge"] };
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const frH = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "");

/** Lit une simulation saisie sous la forme « 08:55 E, 12:30 S, 13:00 E, 17:35 S ». */
function lireSimulation(s: string) {
  const l = s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).map((x) => /^([01]\d|2[0-3]):[0-5]\d\s*[ESes]$/.test(x) ? { heure: x.slice(0, 5), sens: x.slice(-1).toUpperCase() as "E" | "S" } : null);
  return l.every(Boolean) ? (l as { heure: string; sens: "E" | "S" }[]) : null;
}

export default async function Journee({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerSession();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const sp = await searchParams, db = await getDb(), ref = (await getDateReference(db)).date;
  const visibles = await salariesGta(db, a);
  const q = (sp.q ?? "").trim().toLowerCase();
  const trouve = q ? visibles.find((c) => String(c.idCollaborateur) === q || `${c.nom} ${c.prenom}`.toLowerCase().includes(q) || `${c.prenom} ${c.nom}`.toLowerCase().includes(q)) : undefined;
  const idC = trouve?.idCollaborateur ?? (Number(sp.c) || s.idCollaborateur || visibles[0]?.idCollaborateur);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? "") ? sp.d! : ajouterJours(ref, -1);
  const lien = (o: { c?: number; d?: string }) => `/gta/journee?c=${o.c ?? idC}&d=${o.d ?? date}`;
  if (!idC || !(await droitGta(db, a, idC, "lecture"))) return <main><GtaNav actif="/gta/journee" role={s.role} /><h1>Journée salarié</h1><p className="erreur" role="alert">Salarié introuvable ou hors de votre périmètre.</p></main>;
  const ecriture = await droitGta(db, a, idC, "ecriture"), cloturee = await periodeCloturee(db, date);
  const sim = sp.sim ? lireSimulation(sp.sim) : null;
  const d = (await calculerTemps(db, [idC], lundi(date), ajouterJours(lundi(date), 6), ref, sim ? { badgeagesSimules: new Map([[idC, sim.map((x) => ({ date, ...x }))]]) } : {})).get(idC)!;
  const r = d.jours.find((j) => j.date === date)!, sem = d.semaines[0];
  const st = d.statuts.get(date), stLib = STATUT_J[st?.statut ?? "a_valider"];
  const h = await historiqueJournee(db, a, idC, date);
  const actifs = h!.badges.filter((x) => x.b.statut === "actif");
  const absences = await db.select().from(demandesAbsence).where(and(eq(demandesAbsence.idCollaborateur, idC), lte(demandesAbsence.dateDebut, date), gte(demandesAbsence.dateFin, date)));
  const pire = r.anomalies[0]?.niveau;
  const c = d.c, valideur = a.role === "RH_ADMIN" || (a.role === "MANAGER" && a.idCollaborateur !== idC);
  const kpi: [string, string, boolean?][] = [
    ["Théorique", hm(r.theorique)], ["Présence", hm(r.presence)], ["Effectif", hm(r.effectif)], ["Payé", hm(r.paye)],
    ["Retard", hm(r.retard), r.retard > 0], ["Départ anticipé", hm(r.departAnticipe), r.departAnticipe > 0],
    [c.tauxTempsTravail && Number(c.tauxTempsTravail) < 1 ? "Heures compl. (semaine)" : "Heures sup. (semaine)", hm(sem.hs25 + sem.hs50 + sem.hc10 + sem.hc25)],
    ["Nuit", hm(r.nuit)], ["Dimanche", hm(r.dimancheMin)], ["Solde CP", `${Number(c.soldeCp).toLocaleString("fr-FR")} j`], ["Solde RTT", `${Number(c.soldeRtt).toLocaleString("fr-FR")} j`],
  ];
  return (
    <main>
      <GtaNav actif="/gta/journee" role={s.role} />
      <h1>Journée salarié</h1>
      {s.idCollaborateur !== null && idC === s.idCollaborateur && <BadgeuseVirtuelle />}

      <section className="carte bandeau-salarie" aria-label="Salarié et date">
        <form method="get" className="filtres">
          {visibles.length > 1 && <label>Matricule ou nom<input name="q" list="gta-salaries" defaultValue={sp.q ?? ""} placeholder={`${c.idCollaborateur} - ${c.nom}`} /></label>}
          <datalist id="gta-salaries">{visibles.slice(0, 400).map((x) => <option key={x.idCollaborateur} value={String(x.idCollaborateur)}>{x.prenom} {x.nom}</option>)}</datalist>
          <input type="hidden" name="c" value={idC} />
          <label>Date<input type="date" name="d" defaultValue={date} /></label>
          <button type="submit" className="secondaire">Afficher</button>
        </form>
        <p className="boutons"><Link href={lien({ d: ajouterJours(date, -1) })} aria-label="Jour précédent">← Jour précédent</Link><Link href={lien({ d: ajouterJours(date, 1) })} aria-label="Jour suivant">Jour suivant →</Link></p>
        <dl className="fiche">
          <div><dt>Salarié</dt><dd><strong>{c.prenom} {c.nom}</strong> (matricule {c.idCollaborateur})</dd></div>
          <div><dt>Établissement / rayon</dt><dd>Siège et magasins · {c.codeService}</dd></div>
          <div><dt>Emploi / classification</dt><dd>{c.intitulePoste} · {c.niveauClassification}</dd></div>
          <div><dt>Contrat</dt><dd>{c.typeContrat} · {Math.round(Number(c.tauxTempsTravail) * 100)} % ({hm(sem.contrat)} par semaine)</dd></div>
          <div><dt>Profil horaire</dt><dd>{d.cycle ?? "Aucun cycle : horaire par défaut"}</dd></div>
          <div><dt>Journée</dt><dd>{JOURS[r.jour]} {frDate(date)}{r.ferie ? " (férié)" : ""} · <span className={`badge ${stLib[1]}`}>{stLib[0]}</span> {pire ? <span className={`badge ${COUL_NIV[pire]}`}>{NIVEAUX[pire]}</span> : <span className="badge vert">Sans anomalie</span>} {cloturee && <span className="badge gris">Période clôturée</span>}</dd></div>
        </dl>
      </section>
      {sim && <p className="avertissement" role="status">Simulation : résultats calculés avec les badgeages « {sp.sim} », rien n&apos;est enregistré. <Link href={lien({})}>Quitter la simulation</Link></p>}
      {sp.sim && !sim && <p className="erreur" role="alert">Simulation illisible : utilisez le format « 08:55 E, 12:30 S, 13:00 E, 17:35 S ».</p>}

      <section className="grille compteurs-jour" aria-label="Compteurs de la journée">
        {kpi.map(([l, v, alerte]) => <div key={l} className={`kpi ${alerte ? "alerte" : ""}`}><div className="kpi-valeur">{v}</div><div className="kpi-libelle">{l}</div></div>)}
      </section>

      <div className="cartes-gta">
        <section className="carte" aria-labelledby="t-plan">
          <h2 id="t-plan">Planning prévu</h2>
          {r.plage ? <ul className="liste-simple">
            <li>Horaire : <strong>{r.plage.debut} – {r.plage.fin}</strong></li><li>Pause prévue : {r.plage.pause} min</li>
            <li>Durée théorique : {hm(r.theorique)}</li><li>Profil : {r.plage.source === "cycle" ? "horaire du cycle" : "planning ponctuel"}</li>
            {r.plage.activite && <li>Activité : {r.plage.activite}</li>}{r.plage.rayon && <li>Rayon : {r.plage.rayon}</li>}
          </ul> : <p>Repos.</p>}
          {ecriture && !cloturee && <details><summary>Modifier le planning de la journée</summary>
            <FormulaireAction action={planningAction} bouton="Enregistrer le planning">
              <input type="hidden" name="idCollaborateur" value={idC} /><input type="hidden" name="date" value={date} />
              <div className="deux-colonnes">
                <label>Début<input type="time" name="debut" defaultValue={r.plage?.debut ?? "09:00"} /></label><label>Fin<input type="time" name="fin" defaultValue={r.plage?.fin ?? "17:00"} /></label>
                <label>Pause (min)<input name="pause" inputMode="numeric" defaultValue={r.plage?.pause ?? 30} /></label>
                <label>Activité<input name="activite" defaultValue={r.plage?.activite ?? ""} /></label><label>Rayon<input name="rayon" defaultValue={r.plage?.rayon ?? ""} /></label>
              </div>
              <label className="case"><input type="checkbox" name="repos" /> Journée de repos</label>
              <label>Motif<input name="motif" required minLength={3} /></label>
            </FormulaireAction>
          </details>}
        </section>

        <section className="carte" aria-labelledby="t-real">
          <h2 id="t-real">Temps réalisés</h2>
          {actifs.length ? <table><thead><tr><th>Heure</th><th>Sens</th><th>Origine</th><th>Correction</th></tr></thead><tbody>
            {actifs.map(({ b }) => <tr key={b.id}><td>{b.heure}</td><td>{b.sens === "E" ? "Entrée" : "Sortie"}</td><td>{b.origine}{b.terminal ? ` · ${b.terminal}` : ""}{b.motif ? <><br /><span className="sous-titre">{b.motif}</span></> : null}</td>
              <td>{ecriture && !cloturee && <details><summary>Corriger</summary>
                <FormulaireAction action={badgeageAction} bouton="Corriger" className="formulaire"><input type="hidden" name="op" value="corriger" /><input type="hidden" name="id" value={b.id} />
                  <label>Heure<input type="time" name="heure" defaultValue={b.heure} required /></label>
                  <label>Sens<select name="sens" defaultValue={b.sens}><option value="E">Entrée</option><option value="S">Sortie</option></select></label>
                  <label>Motif<input name="motif" required minLength={3} /></label></FormulaireAction>
                <FormulaireAction action={badgeageAction} bouton="Supprimer" secondaire className="formulaire"><input type="hidden" name="op" value="supprimer" /><input type="hidden" name="id" value={b.id} />
                  <label>Motif de suppression<input name="motif" required minLength={3} /></label></FormulaireAction>
              </details>}</td></tr>)}
          </tbody></table> : <p>Aucun badgeage.</p>}
          <p className="sous-titre">Présence {hm(r.presence)} · pauses {hm(r.pauses)} · effectif {hm(r.effectif)} · validé {hm(r.valide)}{r.ecrete ? ` · écrêté ${hm(r.ecrete)}` : ""}</p>
          {ecriture && !cloturee && <details><summary>Ajouter un badgeage</summary>
            <FormulaireAction action={badgeageAction} bouton="Ajouter"><input type="hidden" name="op" value="ajouter" /><input type="hidden" name="idCollaborateur" value={idC} /><input type="hidden" name="date" value={date} />
              <div className="deux-colonnes"><label>Heure<input type="time" name="heure" required /></label><label>Sens<select name="sens"><option value="E">Entrée</option><option value="S">Sortie</option></select></label></div>
              <label>Motif<input name="motif" required minLength={3} /></label></FormulaireAction>
          </details>}
          <form method="get" className="formulaire"><input type="hidden" name="c" value={idC} /><input type="hidden" name="d" value={date} />
            <label>Simuler d&apos;autres badgeages (sans enregistrer)<input name="sim" defaultValue={sp.sim ?? actifs.map(({ b }) => `${b.heure} ${b.sens}`).join(", ")} /></label>
            <button type="submit" className="secondaire">Simuler</button></form>
        </section>

        <section className="carte" aria-labelledby="t-abs">
          <h2 id="t-abs">Absences et consignes</h2>
          {absences.length ? <ul className="liste-simple">{absences.map((x) => <li key={x.id}><strong>{x.type}</strong> du {frDate(x.dateDebut)} au {frDate(x.dateFin)} · {Number(x.jours).toLocaleString("fr-FR")} j · <span className="badge">{x.statut}</span>{x.commentaire ? ` · ${x.commentaire}` : ""}</li>)}</ul> : <p>Aucune absence ce jour.</p>}
          <h3>Variables saisies</h3>
          {h!.vars.length ? <ul className="liste-simple">{h!.vars.map(({ v, email }) => <li key={v.id} className={v.statut === "annule" ? "barre-texte" : undefined}>{varGta(v.code)?.libelle ?? v.code} : {Number(v.quantite).toLocaleString("fr-FR")} {varGta(v.code)?.unite}{v.heureDebut ? ` (${v.heureDebut}–${v.heureFin ?? ""})` : ""} · {v.statut} · {email}{v.commentaire ? ` · ${v.commentaire}` : ""}
            {ecriture && !cloturee && v.statut !== "annule" && <FormulaireAction action={variableAction} bouton="Annuler" secondaire className="formulaire compact"><input type="hidden" name="op" value="annuler" /><input type="hidden" name="id" value={v.id} /><label>Motif<input name="motif" required minLength={3} /></label></FormulaireAction>}</li>)}</ul> : <p>Aucune variable saisie.</p>}
          {ecriture && !cloturee && <details><summary>Saisir une variable</summary>
            <FormulaireAction action={variableAction} bouton="Enregistrer la variable"><input type="hidden" name="op" value="saisir" /><input type="hidden" name="idCollaborateur" value={idC} /><input type="hidden" name="date" value={date} />
              <label>Variable<select name="code">{Object.entries(FAMILLES).map(([f, lib]) => <optgroup key={f} label={lib}>{VARIABLES_GTA.filter((v) => v.famille === f).map((v) => <option key={v.code} value={v.code}>{v.libelle} ({v.unite})</option>)}</optgroup>)}</select></label>
              <div className="deux-colonnes"><label>Quantité<input name="quantite" inputMode="decimal" required /></label><label>Début (facultatif)<input type="time" name="heureDebut" /></label><label>Fin (facultative)<input type="time" name="heureFin" /></label></div>
              <label>Commentaire<input name="commentaire" /></label><label>Justificatif (référence)<input name="justificatif" /></label></FormulaireAction>
          </details>}
          <h3>Consigne</h3>
          {st?.consigne ? <p>{st.consigne}</p> : <p className="sous-titre">Aucune consigne.</p>}
          {ecriture && <details><summary>Consigne pour le manager ou le gestionnaire</summary>
            <FormulaireAction action={consigneAction} bouton="Enregistrer"><input type="hidden" name="idCollaborateur" value={idC} /><input type="hidden" name="date" value={date} />
              <label>Consigne<input name="consigne" defaultValue={st?.consigne ?? ""} /></label><label>Commentaire<input name="commentaire" defaultValue={st?.commentaire ?? ""} /></label></FormulaireAction>
          </details>}
        </section>

        <section className="carte" aria-labelledby="t-ano">
          <h2 id="t-ano">Anomalies</h2>
          {r.anomalies.length ? <ul className="liste-simple anomalies-gta">{r.anomalies.map((x, i) => <li key={i}><span className={`badge ${COUL_NIV[x.niveau]}`}>{NIVEAUX[x.niveau]}</span> <strong>{x.message}</strong>{x.detecte && <> Détecté : {x.detecte}{x.attendu ? `, attendu : ${x.attendu}` : ""}.</>}{x.action && <><br />Action corrective : {x.action}</>}{x.regle && <><br /><span className="sous-titre">Règle : {x.regle}</span></>}</li>)}</ul> : <p>Aucune anomalie.</p>}
          {[...sem.anomalies].map((x, i) => <p key={i} className="avertissement">Semaine : {x.message} ({x.detecte})</p>)}
          {valideur && ecriture && !cloturee && !sim && <div className="actions-ligne">
            <FormulaireAction action={decisionJourneeAction} bouton="Valider la journée" className="carte formulaire compact"><input type="hidden" name="decision" value="valider" /><input type="hidden" name="idCollaborateur" value={idC} /><input type="hidden" name="date" value={date} /><label>Commentaire (facultatif)<input name="commentaire" /></label></FormulaireAction>
            <FormulaireAction action={decisionJourneeAction} bouton="Rejeter" secondaire className="carte formulaire compact"><input type="hidden" name="decision" value="rejeter" /><input type="hidden" name="idCollaborateur" value={idC} /><input type="hidden" name="date" value={date} /><label>Motif du rejet<input name="commentaire" required minLength={5} /></label></FormulaireAction>
          </div>}
          {st?.valideLe && <p className="sous-titre">{stLib[0]} le {frH(st.valideLe)}{st.commentaire ? ` · ${st.commentaire}` : ""}</p>}
        </section>
      </div>

      <details className="carte"><summary>Voir le détail du calcul</summary>
        {r.etapes.map((e) => <section key={e.titre}><h3>{e.titre}</h3><ul className="liste-simple">{e.lignes.map((l, i) => <li key={i}>{l}</li>)}</ul></section>)}
        <h3>Semaine du {frDate(sem.debut)} au {frDate(sem.fin)}</h3>
        <p>Temps validé {hm(sem.valide)} pour {hm(sem.contrat)} au contrat : heures supplémentaires 25 % {hm(sem.hs25)}, 50 % {hm(sem.hs50)} ; complémentaires 10 % {hm(sem.hc10)}, 25 % {hm(sem.hc25)}.</p>
      </details>
      <details className="carte"><summary>Historique des modifications</summary>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Versions des badgeages (défilement horizontal possible)">
          <table><thead><tr><th>Badgeage</th><th>Statut</th><th>Origine</th><th>Motif</th><th>Auteur</th><th>Date</th></tr></thead>
            <tbody>{h!.badges.map(({ b, email }) => <tr key={b.id}><td>{b.sens} {b.heure}{b.idPrecedent ? ` (remplace n° ${b.idPrecedent})` : ""}</td><td>{b.statut === "actif" ? "Actif" : b.statut === "remplace" ? "Remplacé (original conservé)" : "Supprimé"}</td><td>{b.origine}</td><td>{b.motif ?? ""}</td><td>{email ?? "badgeuse"}</td><td>{frH(b.creeLe)}</td></tr>)}</tbody></table>
        </div>
        <ul className="liste-simple">{h!.journal.map(({ j, email }) => <li key={j.id}>{frH(j.creeLe)} · {email} · {j.action.replace("gta_", "").replaceAll("_", " ")} · <code>{JSON.stringify(j.detail)}</code></li>)}</ul>
      </details>
      {a.role === "RH_ADMIN" && <p className="sous-titre">Mode administrateur : la RH peut corriger une journée validée (la validation est alors levée et tracée). {cloturee ? <Link href="/gta/periodes">Rouvrir la période (motif obligatoire)</Link> : null}</p>}
    </main>
  );
}

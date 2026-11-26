import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { dernierJ, etatPeriode, listerPeriodesGta, premierJ } from "@/lib/gta-periodes-db";
import { salariesGta } from "@/lib/gta-temps-db";
import { hm, NIVEAUX, ORDRE_NIVEAU, varGta, type Niveau } from "@/lib/gta-temps";
import { libelleMois } from "@/lib/paie";
import { FormulaireAction } from "@/components/formulaire-action";
import { GtaNav } from "@/components/gta-nav";
import { cloturerAction, rouvrirAction, validationCollectiveAction, validerGtaPaieAction } from "../../gta-temps-actions";

export const dynamic = "force-dynamic";
const COUL: Record<Niveau, string> = { information: "bleu", avertissement: "orange", anomalie: "orange", majeure: "rouge", bloquante: "rouge" };
const frH = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "");

export default async function Periodes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER");
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const sp = await searchParams, db = await getDb(), ref = (await getDateReference(db)).date;
  const choix = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mois ?? "") ? sp.mois! : ref.slice(0, 7);
  const [an, mo] = choix.split("-").map(Number);
  const e = await etatPeriode(db, a, an, mo, ref, { service: sp.service || undefined });
  const services = [...new Set((await salariesGta(db, a)).map((c) => c.codeService))].sort();
  const niv = sp.niveau as Niveau | undefined;
  const anomalies = e.lignes.flatMap((l) => l.anomalies.map((x) => ({ ...x, l }))).filter((x) => (!niv || x.niveau === niv) && (!sp.code || x.code === sp.code)).sort((x, y) => ORDRE_NIVEAU[y.niveau] - ORDRE_NIVEAU[x.niveau] || x.date.localeCompare(y.date));
  const codes = [...new Set(e.lignes.flatMap((l) => l.anomalies.map((x) => x.code)))].sort();
  const periodes = s.role === "RH_ADMIN" ? await listerPeriodesGta(db) : [];
  const total = { pl: e.lignes.reduce((t, l) => t + l.joursPlanifies, 0), va: e.lignes.reduce((t, l) => t + l.joursValides, 0) };
  const cloturee = e.statut === "cloturee";
  const vars = cloturee ? (e.periode?.resultat as { salaries: { id: number; nom: string; variables: { code: string; quantite: number; origine: string }[] }[] } | null)?.salaries ?? [] : [];
  return (
    <main className="page-large">
      <GtaNav actif="/gta/periodes" role={s.role} />
      <h1>Anomalies, validation et clôture · {libelleMois(an, mo)}</h1>
      <form className="filtres" method="get">
        <label>Mois<input type="month" name="mois" defaultValue={choix} /></label>
        <label>Service<select name="service" defaultValue={sp.service ?? ""}><option value="">Tous</option>{services.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Niveau<select name="niveau" defaultValue={sp.niveau ?? ""}><option value="">Tous</option>{(Object.keys(NIVEAUX) as Niveau[]).map((k) => <option key={k} value={k}>{NIVEAUX[k]}</option>)}</select></label>
        <label>Type<select name="code" defaultValue={sp.code ?? ""}><option value="">Tous</option>{codes.map((c) => <option key={c}>{c}</option>)}</select></label>
        <button type="submit" className="secondaire">Afficher</button>
      </form>
      <p className={cloturee ? "succes" : "sous-titre"} role="status">
        {cloturee ? <>Période clôturée le {frH(e.periode!.clotureLe)} : variables figées. {e.periode?.exporteLe ? `Importée en paie le ${frH(e.periode.exporteLe)}.` : "Import en paie à faire manuellement depuis la période de paie."}</> : <>Période ouverte · {total.va} journée(s) validée(s) sur {total.pl} ({total.pl ? Math.round(total.va / total.pl * 100) : 0} %).</>}
      </p>

      <h2>Salariés</h2>
      <FormulaireAction action={validationCollectiveAction} bouton="Valider les journées des salariés cochés (sans anomalie bloquante)" className="carte formulaire pleine-largeur">
        <input type="hidden" name="debut" value={premierJ(an, mo)} /><input type="hidden" name="fin" value={e.jusquA < dernierJ(an, mo) ? e.jusquA : dernierJ(an, mo)} />
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Salariés de la période (défilement horizontal possible)">
          <table className="large">
            <thead><tr><th>Sélection</th><th>Salarié</th><th>Service</th><th>Validées</th><th>Anomalies</th><th>Théorique</th><th>Validé</th><th>HS / HC</th><th>Nuit / dim. / férié</th></tr></thead>
            <tbody>{e.lignes.map((l) => (
              <tr key={l.id}>
                <td><input type="checkbox" name="ids" value={l.id} aria-label={`Sélectionner ${l.prenom} ${l.nom}`} defaultChecked={!cloturee && l.id !== s.idCollaborateur} disabled={cloturee || l.id === s.idCollaborateur} /></td>
                <td><Link href={`/gta/journee?c=${l.id}&d=${l.anomalies[0]?.date ?? e.jusquA}`}>{l.prenom} {l.nom}</Link></td><td>{l.service}</td>
                <td>{l.joursValides}/{l.joursPlanifies}{l.joursRejetes ? ` · ${l.joursRejetes} rejetée(s)` : ""}</td>
                <td>{l.pire ? <span className={`badge ${COUL[l.pire]}`}>{l.anomalies.length} · {NIVEAUX[l.pire]}</span> : "—"}</td>
                <td>{hm(l.theorique)}</td><td>{hm(l.valide)}</td><td>{l.hs.toLocaleString("fr-FR")} / {l.hc.toLocaleString("fr-FR")} h</td><td>{l.nuit.toLocaleString("fr-FR")} / {l.dimanche.toLocaleString("fr-FR")} / {l.ferie.toLocaleString("fr-FR")} h</td>
              </tr>))}</tbody>
          </table>
        </div>
      </FormulaireAction>

      <h2>Centre d&apos;anomalies GTA ({anomalies.length})</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Anomalies GTA (défilement horizontal possible)">
        <table><thead><tr><th>Niveau</th><th>Date</th><th>Salarié</th><th>Anomalie</th><th>Détecté / attendu</th><th>Action corrective</th></tr></thead>
          <tbody>{anomalies.slice(0, 300).map((x, i) => (
            <tr key={i}><td><span className={`badge ${COUL[x.niveau]}`}>{NIVEAUX[x.niveau]}</span></td><td>{x.date.split("-").reverse().join("/")}</td>
              <td><Link href={`/gta/journee?c=${x.l.id}&d=${x.date}`}>{x.l.prenom} {x.l.nom}</Link></td><td><code>{x.code}</code> {x.message}{x.regle ? <><br /><span className="sous-titre">{x.regle}</span></> : null}</td>
              <td>{x.detecte}{x.attendu ? ` / ${x.attendu}` : ""}</td><td>{x.action}</td></tr>))}</tbody>
        </table>
      </div>
      {anomalies.length > 300 && <p className="sous-titre">300 premières anomalies affichées : filtrez par niveau, type ou service.</p>}

      {s.role === "RH_ADMIN" && <>
        <h2>Clôture de la période</h2>
        {!e.periode?.exporteLe && <FormulaireAction action={validerGtaPaieAction} bouton={`Valider la GTA de ${libelleMois(an, mo)} et l'envoyer en paie`} className="carte formulaire compact gta-vers-paie">
          <input type="hidden" name="annee" value={an} /><input type="hidden" name="mois" value={mo} />
          <p className="sous-titre">En un clic : validation des journées sans anomalie bloquante, clôture de la période, ouverture de la paie du mois si besoin et import des variables (heures supplémentaires, complémentaires, absences). S&apos;il reste une anomalie bloquante, rien n&apos;est envoyé et la liste des corrections s&apos;affiche.</p>
        </FormulaireAction>}
        {e.periode?.exporteLe && e.periode.idPeriodePaie && <p className="succes">{`Variables envoyées en paie le ${frH(e.periode.exporteLe)}.`} <Link href={`/paie/${e.periode.idPeriodePaie}`}>Voir la période de paie</Link></p>}
        {!cloturee ? <FormulaireAction action={cloturerAction} bouton={`Clôturer ${libelleMois(an, mo)}`} className="carte formulaire compact">
          <input type="hidden" name="annee" value={an} /><input type="hidden" name="mois" value={mo} />
          <p className="sous-titre">Possible une fois le mois terminé, sans anomalie bloquante et avec toutes les journées validées. Les variables de paie sont alors figées ; leur import dans la paie se fait manuellement depuis la période de paie.</p>
        </FormulaireAction> : <FormulaireAction action={rouvrirAction} bouton="Rouvrir la période" secondaire className="carte formulaire compact">
          <input type="hidden" name="annee" value={an} /><input type="hidden" name="mois" value={mo} />
          <label>Motif de réouverture (obligatoire)<input name="motif" required minLength={10} /></label>
          {e.periode?.exporteLe && <p className="avertissement">Les variables ont déjà été importées en paie : après correction, refaites l&apos;import (il remplace l&apos;import précédent sans doublon).</p>}
        </FormulaireAction>}
        {cloturee && <>
          <h3>Variables de paie figées</h3>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Variables figées (défilement horizontal possible)">
            <table><thead><tr><th>Salarié</th><th>Variables</th></tr></thead><tbody>{vars.filter((x) => x.variables.length).map((x) => <tr key={x.id}><td>{x.nom}</td><td>{x.variables.map((v) => `${varGta(v.code)?.libelle ?? v.code} : ${v.quantite.toLocaleString("fr-FR")} ${varGta(v.code)?.unite ?? ""}`).join(" · ")}</td></tr>)}</tbody></table>
          </div>
        </>}
        {periodes.length > 0 && <><h3>Historique des périodes</h3><ul className="liste-simple">{periodes.map((p) => <li key={p.id}><Link href={`/gta/periodes?mois=${p.annee}-${String(p.mois).padStart(2, "0")}`}>{libelleMois(p.annee, p.mois)}</Link> · {p.statut === "cloturee" ? `clôturée le ${frH(p.clotureLe)}` : "rouverte"}{p.motifReouverture ? ` · dernière réouverture : ${p.motifReouverture}` : ""}{p.exporteLe ? ` · importée en paie le ${frH(p.exporteLe)}` : ""}</li>)}</ul></>}
      </>}
    </main>
  );
}

import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { RESSOURCES, TYPES_RPS, STATUTS_RPS, CADRE_LEGAL, type StatutRps, type TypeRps } from "@/lib/rps";
import { equipeDirecte, mesSignalements } from "@/lib/rps-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { signalerAction } from "../rps-actions";

export const dynamic = "force-dynamic";

/** Santé et bien-être (lot 46) : lignes d'écoute, signalement confidentiel à la RH, signalement de détresse par le manager. */
export default async function BienEtre() {
  const s = await exigerSession(), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const equipe = await equipeDirecte(db, a);
  const mes = await mesSignalements(db, a);
  return (
    <main>
      <h1>Santé et bien-être au travail</h1>
      <div className="alerte-urgence" role="note"><strong>En cas de danger immédiat</strong>, appelez le <a href="tel:15">15</a> ou le <a href="tel:112">112</a>. Si vous pensez au suicide, ou si vous êtes inquiet pour quelqu&apos;un : <a href="tel:3114">3114</a>, 24 h/24, gratuit.</div>
      <h2>Trouver une écoute</h2>
      <div className="ressources-rps">
        {RESSOURCES.map((r) => (
          <article key={r.id} className={`carte${r.urgence ? " urgence" : ""}`}>
            <h3>{r.nom}</h3>
            {r.numero && <p className="numero"><a href={`tel:${r.numero.replace(/\s/g, "")}`}>{r.numero}</a></p>}
            <p>{r.pour}</p>
            <p className="discret">{r.quand} · <a href={r.url} target="_blank" rel="noopener noreferrer">site officiel ↗</a></p>
          </article>
        ))}
      </div>
      <p className="discret">Horaires vérifiés en novembre 2026 sur sante.fr ; ils peuvent évoluer.</p>

      <h2 id="t-signaler">Signaler une situation à la RH (confidentiel)</h2>
      <p>Votre message est lu uniquement par l&apos;équipe RH. Il n&apos;est pas transmis à votre manager. Vous êtes protégé(e) si vous signalez de bonne foi.</p>
      <FormulaireAction action={signalerAction} bouton="Envoyer à la RH" vider>
        <label>Situation<select name="type" defaultValue="harcelement_moral">
          {(Object.keys(TYPES_RPS) as TypeRps[]).filter((k) => k !== "detresse").map((k) => <option key={k} value={k}>{TYPES_RPS[k]}</option>)}
        </select></label>
        <fieldset className="choix-radio"><legend>Vous êtes</legend>
          <label className="case"><input type="radio" name="qualite" value="victime" defaultChecked /> concerné(e)</label>
          <label className="case"><input type="radio" name="qualite" value="temoin" /> témoin</label>
        </fieldset>
        <label>Que se passe-t-il ? (faits, dates, lieux)<textarea name="description" rows={5} required minLength={20} maxLength={5000} /></label>
        <label>Personne(s) mise(s) en cause (facultatif)<input name="personnesMisesEnCause" maxLength={500} /></label>
        <label>Pièces jointes (facultatif : captures, courriels, certificats… 5 au plus, 5 Mo chacune, PDF, images ou Word)<input type="file" name="pieces" multiple accept=".pdf,.png,.jpg,.jpeg,.docx" /></label>
        <label className="case"><input type="checkbox" name="rappel" defaultChecked /> Je souhaite être recontacté(e) par la RH</label>
      </FormulaireAction>

      {equipe.length > 0 && (
        <section aria-labelledby="t-detresse">
          <h2 id="t-detresse">Signaler la détresse d&apos;un membre de mon équipe</h2>
          <p>Vous avez remarqué un changement inquiétant (isolement, épuisement, propos alarmants) ? Prévenez la RH : elle pourra proposer un rendez-vous avec la médecine du travail. En cas de propos suicidaires, appelez aussi le 3114.</p>
          <FormulaireAction action={signalerAction} bouton="Prévenir la RH" vider>
            <input type="hidden" name="type" value="detresse" /><input type="hidden" name="qualite" value="manager" /><input type="hidden" name="rappel" value="on" />
            <label>Personne concernée<select name="idConcerne" required defaultValue=""><option value="" disabled>Choisir…</option>{equipe.map((x) => <option key={x.id} value={x.id}>{x.prenom} {x.nom}</option>)}</select></label>
            <label>Ce que vous avez observé<textarea name="description" rows={4} required minLength={20} maxLength={5000} /></label>
          </FormulaireAction>
        </section>
      )}

      {mes.length > 0 && (
        <section aria-labelledby="t-mes"><h2 id="t-mes">Mes signalements</h2>
          <table><thead><tr><th>Date</th><th>Situation</th><th>État</th></tr></thead>
            <tbody>{mes.map((m) => <tr key={m.id}><td>{m.creeLe.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td><td>{TYPES_RPS[m.type as TypeRps]}</td><td>{STATUTS_RPS[m.statut as StatutRps]}</td></tr>)}</tbody></table>
        </section>
      )}
      {s.role === "RH_ADMIN" && <p><Link href="/bien-etre/signalements">Traiter les signalements reçus</Link></p>}
      <details><summary>Cadre légal</summary><ul>{CADRE_LEGAL.map((c) => <li key={c}>{c}</li>)}</ul></details>
    </main>
  );
}

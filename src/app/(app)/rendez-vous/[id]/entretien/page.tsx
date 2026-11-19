import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { lireEntretien, mentionsDe } from "@/lib/entretien-db";
import { INFORMATION_CONSENTEMENT, SECTIONS } from "@/lib/entretien";
import { libelleCreneau } from "@/lib/rdv";
import { FormulaireAction } from "@/components/formulaire-action";
import { Captation, Rafraichir } from "./captation";
import { accepterAction, arretAction, finaliserAction, formulaireAction, leverArretAction, lireAction, notesAction, proposerAction, refuserAction, terminerAction } from "./actions";

export const dynamic = "force-dynamic";
const h = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
const ETATS: Record<string, string> = { preparation: "Recueil des accords", en_cours: "Entretien en cours", redaction: "Rédaction du compte-rendu", a_lire: "Prise de connaissance", clos: "Clos" };

export default async function PageEntretien({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession(), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const id = Number((await params).id);
  const l = Number.isInteger(id) ? await lireEntretien(db, a, id) : null;
  if (!l) notFound();
  const { rdv, entretien: e } = l;
  const retenu = rdv.idCreneauRetenu ? l.creneaux.find((c) => c.id === rdv.idCreneauRetenu) : null;
  const jeParticipe = l.attendus.some((x) => x.idUtilisateur === a.idUtilisateur);
  const actif = e && (e.statut === "preparation" || e.statut === "en_cours");
  const monArret = e?.demandesArret.find((d) => !d.levee && d.idUtilisateur === a.idUtilisateur);
  const cache = <input type="hidden" name="id" value={rdv.id} />;
  return (
    <main>
      <p><Link href={`/rendez-vous/${rdv.id}`}>← {rdv.titre}</Link></p>
      <h1>Entretien et compte-rendu</h1>
      <p className="sous-titre">{rdv.titre}{retenu ? ` · ${libelleCreneau(retenu.debut, retenu.fin)}` : ""} · organisé par {l.organisateur}{e ? <> · <span className={`badge ${e.statut === "clos" ? "vert" : "bleu"}`}>{ETATS[e.statut]}</span></> : null}</p>
      {actif && <Rafraichir />}
      {e?.statut === "a_lire" && <Rafraichir secondes={10} />}

      {rdv.lienVisio && rdv.statut === "confirme" && (
        <p className="carte lien-visio"><strong>Visioconférence</strong> · <a href={rdv.lienVisio} target="_blank" rel="noopener noreferrer" className="bouton">Rejoindre la visio ↗</a> <small>Ouvrez la visio dans un autre onglet et gardez cette page ouverte pendant l&apos;entretien.</small></p>
      )}

      {!e && (rdv.statut !== "confirme" ? <p className="info">Le rendez-vous doit être confirmé avant de préparer l&apos;entretien.</p>
        : l.estOrganisateur ? (
          <section aria-labelledby="t-prop" className="carte">
            <h2 id="t-prop">Proposer l&apos;enregistrement</h2>
            <p>Chaque participant recevra une demande d&apos;accord. Sans l&apos;accord de tous, l&apos;entretien a lieu normalement, sans captation ; vous pourrez rédiger le compte-rendu vous-même.</p>
            <ul>{INFORMATION_CONSENTEMENT.map((t) => <li key={t}>{t}</li>)}</ul>
            <FormulaireAction action={proposerAction} bouton="Demander l'accord des participants" className="formulaire">{cache}</FormulaireAction>
          </section>
        ) : <p className="info">L&apos;organisateur n&apos;a pas proposé d&apos;enregistrer cet entretien.</p>)}

      {e && <>
        <section aria-labelledby="t-acc">
          <h2 id="t-acc">Accords à l&apos;enregistrement et à la retranscription</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Accords"><table>
            <thead><tr><th>Personne</th><th>Décision</th><th>Horodatage</th></tr></thead>
            <tbody>{l.attendus.map((x) => { const c = e.consentements.find((k) => k.idUtilisateur === x.idUtilisateur); return (
              <tr key={x.idUtilisateur}><td>{c?.nom ?? x.nom ?? l.organisateur}</td><td>{c ? <span className={`badge ${c.decision === "accepte" ? "vert" : "rouge"}`}>{c.decision === "accepte" ? "Accepte" : "Refuse"}</span> : <span className="badge orange">En attente</span>}</td><td>{c ? h(c.le) : "—"}</td></tr>); })}</tbody>
          </table></div>
          {jeParticipe && actif && !l.estOrganisateur && (
            <details className="carte" open={!l.monConsentement}><summary>{l.monConsentement ? "Modifier ma décision" : "Votre décision"}</summary>
              <ul>{INFORMATION_CONSENTEMENT.map((t) => <li key={t}>{t}</li>)}</ul>
              <div className="actions-ligne">
                {e.captation === "non_demarree" && <FormulaireAction action={accepterAction} bouton="J'accepte l'enregistrement et la retranscription" className="formulaire">{cache}</FormulaireAction>}
                <FormulaireAction action={refuserAction} bouton={l.monConsentement?.decision === "accepte" ? "Je retire mon accord" : "Je refuse"} secondaire className="formulaire">{cache}</FormulaireAction>
              </div>
            </details>
          )}
          {l.refus && <p className="info">Un participant a refusé : l&apos;entretien se déroule sans captation. L&apos;organisateur rédige le compte-rendu.</p>}
        </section>

        {actif && <section aria-labelledby="t-capt">
          <h2 id="t-capt">Pendant l&apos;entretien</h2>
          {l.estOrganisateur && <Captation id={rdv.id} captation={e.captation} peutDemarrer={l.tousConsentent && !l.arretActif}
            motifBlocage={l.arretActif ? `Arrêt demandé par ${e.demandesArret.filter((d) => !d.levee).map((d) => d.nom).join(", ")} : la captation reprendra seulement si la demande est levée.` : !l.tousConsentent ? "En attente de l'accord de tous les participants." : undefined} />}
          {!l.estOrganisateur && <p className="carte">Captation : {e.captation === "en_cours" ? <span className="badge rouge">● en cours</span> : e.captation === "suspendue" ? <span className="badge orange">suspendue</span> : <span className="badge gris">non démarrée</span>}</p>}
          {jeParticipe && e.captation !== "non_demarree" && (monArret
            ? <FormulaireAction action={leverArretAction} bouton="Lever ma demande d'arrêt (autoriser la reprise)" secondaire className="formulaire">{cache}<p>Vous avez demandé l&apos;arrêt le {h(monArret.le)}.</p></FormulaireAction>
            : <FormulaireAction action={arretAction} bouton="Arrêter la captation" className="formulaire arret-captation">{cache}<p>Vous pouvez à tout moment demander l&apos;arrêt de l&apos;enregistrement : il s&apos;interrompt immédiatement et l&apos;entretien continue.</p></FormulaireAction>)}
          {l.estOrganisateur && e.captation === "en_cours" && (
            <details className="carte"><summary>Saisir des notes (si la reconnaissance vocale n&apos;est pas disponible)</summary>
              <FormulaireAction action={notesAction} bouton="Ajouter à la transcription" className="formulaire" vider>{cache}<label>Texte<textarea name="texte" rows={3} maxLength={5000} /></label></FormulaireAction>
            </details>
          )}
          {e.transcription && <details className="carte" open><summary>Transcription en cours ({e.transcription.length} caractères)</summary><pre className="transcription">{e.transcription.slice(-3000)}</pre></details>}
          {e.demandesArret.length > 0 && <ul>{e.demandesArret.map((d, i) => <li key={i}>Arrêt demandé par {d.nom} le {h(d.le)}{d.levee ? ` (levé le ${h(d.levee)})` : ""}</li>)}</ul>}
          {l.estOrganisateur && <FormulaireAction action={terminerAction} bouton="Terminer l'entretien et préparer le compte-rendu" className="formulaire">{cache}<p>La captation est close et le formulaire type est pré-rempli à partir de la transcription ({process.env.ANTHROPIC_API_KEY ? "mise en forme par l'IA Claude" : "tri automatique local, sans IA externe"}). Vous le relisez et le complétez ensuite.</p></FormulaireAction>}
        </section>}

        {e.statut === "redaction" && l.estOrganisateur && (
          <section aria-labelledby="t-cr">
            <h2 id="t-cr">Compte-rendu (modifiable)</h2>
            <p><a className="bouton secondaire" href={`/api/entretien/${rdv.id}/word`}>Télécharger en Word (.docx)</a> <small>Vous pouvez aussi le modifier ici ; c&apos;est la version enregistrée ci-dessous qui sera transformée en PDF.</small></p>
            <FormulaireAction action={formulaireAction} bouton="Enregistrer le compte-rendu" className="carte formulaire">
              {cache}
              {SECTIONS.map((x) => <label key={x.cle}>{x.titre}<textarea name={x.cle} rows={x.cle === "points" ? 6 : 3} defaultValue={e.formulaire?.[x.cle] ?? ""} maxLength={8000} /></label>)}
            </FormulaireAction>
            <FormulaireAction action={finaliserAction} bouton="Finaliser et envoyer pour prise de connaissance" className="carte formulaire">{cache}<p>Le compte-rendu sera figé. Chaque personne présente devra en prendre connaissance (horodatage) ; le PDF sera alors versé dans les dossiers.</p></FormulaireAction>
          </section>
        )}
        {e.statut === "redaction" && !l.estOrganisateur && <p className="info">L&apos;organisateur rédige le compte-rendu. Vous serez notifié pour en prendre connaissance.</p>}

        {(e.statut === "a_lire" || e.statut === "clos") && (
          <section aria-labelledby="t-lec">
            <h2 id="t-lec">Compte-rendu</h2>
            {e.statut === "clos" && <p><a className="bouton" href={`/api/entretien/${rdv.id}/pdf`} target="_blank" rel="noopener noreferrer">Ouvrir le PDF</a> <a className="bouton secondaire" href={`/api/entretien/${rdv.id}/pdf`} download>Télécharger / imprimer</a> <a className="bouton secondaire" href={`/api/entretien/${rdv.id}/word`}>Version Word</a> <small>Le PDF est aussi dans votre dossier (documents).</small></p>}
            <div className="carte compte-rendu">{SECTIONS.map((x) => <div key={x.cle}><h3>{x.titre}</h3>{(e.formulaire?.[x.cle] ?? "").trim() ? <p className="pre-ligne">{e.formulaire![x.cle]}</p> : <p className="discret">(non renseigné)</p>}</div>)}
              <h3>Mentions</h3><ul className="mentions">{mentionsDe(e).map((m) => <li key={m}><small>{m}</small></li>)}</ul>
            </div>
            <h3>Prises de connaissance</h3>
            <ul>{l.attendus.map((x) => { const p = e.prisesConnaissance.find((k) => k.idUtilisateur === x.idUtilisateur); return <li key={x.idUtilisateur}>{p ? `${p.nom} : lu le ${h(p.le)}` : `${x.nom || l.organisateur} : en attente`}</li>; })}</ul>
            {e.statut === "a_lire" && jeParticipe && !l.maPrise && (
              <FormulaireAction action={lireAction} bouton="J'ai pris connaissance de ce compte-rendu" className="carte formulaire">{cache}
                <label>Commentaire (facultatif, ajouté au compte-rendu)<textarea name="commentaire" rows={2} maxLength={2000} /></label>
              </FormulaireAction>
            )}
            {e.transcriptionInfo && <p className="discret"><small>Transcription brute : {e.transcriptionInfo}.</small></p>}
          </section>
        )}
      </>}
    </main>
  );
}

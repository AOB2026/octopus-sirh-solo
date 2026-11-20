import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { fichiersRdv, lireRdv, suggestions } from "@/lib/rdv-db";
import { MODALITES, STATUTS_PARTICIPANT, STATUTS_RDV, TYPES_RDV, heureParis, libelleCreneau, versHeureParis } from "@/lib/rdv";
import { FormulaireAction } from "@/components/formulaire-action";
import { ChoixCreneaux } from "../creneaux";
import { annulerAction, choisirAction, modifierAction, reporterAction, validerAction } from "../actions";

export const dynamic = "force-dynamic";
const jourLong = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });

export default async function DetailRdv({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession(), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const id = Number((await params).id);
  const l = Number.isInteger(id) ? await lireRdv(db, a, id) : null;
  if (!l) notFound();
  const { rdv, moi } = l;
  const annule = rdv.statut === "annule";
  const pris = new Set(l.participants.filter((p) => p.p.id !== moi?.p.id && ["choisi", "confirme"].includes(p.p.statut)).map((p) => p.p.idCreneau));
  const futurs = l.actifs.filter((c) => c.debut.getTime() > Date.now());
  const jours = [...new Set(futurs.map((c) => jourLong(c.debut)))];
  const monCreneau = moi?.p.idCreneau ? l.creneaux.find((c) => c.id === moi.p.idCreneau) : null;
  const retenu = rdv.idCreneauRetenu ? l.creneaux.find((c) => c.id === rdv.idCreneauRetenu) : null;
  const confirmePourMoi = (moi?.p.statut === "confirme") || (l.estOrganisateur && rdv.statut === "confirme");
  const votes = new Map<number, number>(); for (const p of l.participants) if (p.p.idCreneau && p.p.statut === "choisi") votes.set(p.p.idCreneau, (votes.get(p.p.idCreneau) ?? 0) + 1);
  const fichiers = await fichiersRdv(db, rdv.id);
  const sug = l.estOrganisateur && !annule ? (await suggestions(db, a, rdv.dureeMin)).map((c) => ({ valeur: versHeureParis(c.debut), libelle: `${heureParis(c.debut)}-${heureParis(c.fin)}`, jour: c.debut.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short" }) })) : [];
  return (
    <main>
      <p><Link href="/rendez-vous">← Rendez-vous</Link></p>
      <h1>{rdv.titre}</h1>
      <p className="sous-titre">{TYPES_RDV[rdv.type as keyof typeof TYPES_RDV]} · {MODALITES[rdv.modalite as keyof typeof MODALITES]}{rdv.lieu ? ` · ${rdv.lieu}` : ""} · {rdv.dureeMin} min · organisé par {l.organisateur} · <span className={`badge ${annule ? "gris" : rdv.statut === "confirme" ? "vert" : "orange"}`}>{STATUTS_RDV[rdv.statut as keyof typeof STATUTS_RDV]}</span></p>
      {rdv.mode === "impose" && <p className="info">Rendez-vous fixé par l&apos;organisateur (pas de choix de créneau).</p>}
      {rdv.message && <p className="carte">{rdv.message}</p>}
      {(fichiers.length > 0 || rdv.liens.length > 0) && (
        <section className="carte" aria-labelledby="t-pj"><h2 id="t-pj">Documents et liens</h2>
          <ul>
            {fichiers.map((f) => <li key={f.id}><a href={`/api/rendez-vous/${rdv.id}/fichiers/${f.id}`}>{f.nomFichier}</a> <small>({Math.max(1, Math.round(f.tailleOctets / 1024))} Ko)</small></li>)}
            {rdv.liens.map((x, i) => <li key={`l${i}`}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.libelle} ↗</a></li>)}
          </ul>
        </section>
      )}
      {annule && <p className="erreur" role="status">Ce rendez-vous a été annulé{rdv.historique.at(-1)?.detail ? ` : ${rdv.historique.at(-1)!.detail}` : ""}.</p>}
      {!annule && rdv.modalite === "visio" && rdv.lienVisio && (
        <p className="carte lien-visio"><strong>Visioconférence</strong> · {confirmePourMoi ? <a href={rdv.lienVisio} target="_blank" rel="noopener noreferrer" className="bouton">Rejoindre la visio ↗</a> : "le lien sera actif une fois le rendez-vous confirmé"} <small>{rdv.lienVisio}</small></p>
      )}
      {!annule && confirmePourMoi && rdv.statut === "confirme" && (
        <p className="carte"><strong>Entretien</strong> · <Link href={`/rendez-vous/${rdv.id}/entretien`} className="bouton secondaire">Enregistrement et compte-rendu</Link> <small>accords, retranscription, compte-rendu à lire</small></p>
      )}

      {moi && !l.estOrganisateur && !annule && (
        <section aria-labelledby="t-choix">
          <h2 id="t-choix">{moi.p.statut === "confirme" ? "Votre rendez-vous" : "Choisissez votre créneau"}</h2>
          {moi.p.statut === "confirme" && monCreneau ? <p className="carte etat-signature">Confirmé : <strong>{libelleCreneau(monCreneau.debut, monCreneau.fin)}</strong>. Il est dans votre <Link href="/calendrier">calendrier</Link>.</p> : (
            <FormulaireAction action={choisirAction} bouton="Envoyer ma réponse" className="carte formulaire">
              <input type="hidden" name="id" value={rdv.id} />
              {moi.p.statut === "choisi" && monCreneau && <p className="info">Votre choix actuel : {libelleCreneau(monCreneau.debut, monCreneau.fin)} (en attente de validation). Vous pouvez le changer.</p>}
              <div className="grille-jours" role="radiogroup" aria-label="Créneaux disponibles">{jours.map((j) => (
                <div key={j} className="jour-creneaux"><strong>{j}</strong>
                  {futurs.filter((c) => jourLong(c.debut) === j).map((c) => { const indispo = rdv.mode === "individuel" && pris.has(c.id); return (
                    <label key={c.id} className={`pastille-creneau${indispo ? " pris" : ""}`}><input type="radio" name="idCreneau" value={c.id} disabled={indispo} defaultChecked={moi.p.idCreneau === c.id} required /> {heureParis(c.debut)}{indispo ? " (pris)" : ""}</label>); })}
                </div>))}
                <div className="jour-creneaux"><strong>Aucun ne convient</strong><label className="pastille-creneau"><input type="radio" name="idCreneau" value="aucun" /> Indiquer mes disponibilités</label></div>
              </div>
              <label>Commentaire (obligatoire si aucun créneau ne convient)<input name="commentaire" maxLength={500} /></label>
            </FormulaireAction>
          )}
        </section>
      )}

      <section aria-labelledby="t-part">
        <h2 id="t-part">Participants</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Participants"><table>
          <thead><tr><th>Personne</th><th>Réponse</th><th>Créneau</th><th>Commentaire</th></tr></thead>
          <tbody>{l.participants.map((p) => { const c = p.p.idCreneau ? l.creneaux.find((k) => k.id === p.p.idCreneau) : null; return (
            <tr key={p.p.id}><td>{p.prenom} {p.nom}</td><td>{STATUTS_PARTICIPANT[p.p.statut as keyof typeof STATUTS_PARTICIPANT]}</td><td>{c ? libelleCreneau(c.debut, c.fin) : "—"}</td><td>{p.p.commentaire ?? ""}</td></tr>); })}</tbody>
        </table></div>
        {retenu && <p>Créneau retenu : <strong>{libelleCreneau(retenu.debut, retenu.fin)}</strong></p>}
      </section>

      {l.estOrganisateur && !annule && <>
        {rdv.statut !== "confirme" && l.participants.some((p) => p.p.statut === "choisi") && (
          <FormulaireAction action={validerAction} bouton={rdv.mode === "collectif" ? "Valider ce créneau pour tous" : "Valider les créneaux choisis"} className="carte formulaire">
            <input type="hidden" name="id" value={rdv.id} />
            {rdv.mode === "collectif" ? <label>Créneau retenu<select name="idCreneau" defaultValue={[...votes.entries()].sort((x, y) => y[1] - x[1])[0]?.[0]}>{l.actifs.map((c) => <option key={c.id} value={c.id}>{libelleCreneau(c.debut, c.fin)} · {votes.get(c.id) ?? 0} vote(s)</option>)}</select></label>
              : <p>Les créneaux choisis par les participants seront confirmés et ajoutés aux calendriers.</p>}
          </FormulaireAction>
        )}
        <details className="carte"><summary>Modifier le rendez-vous</summary>
          <FormulaireAction action={modifierAction} bouton="Enregistrer et prévenir les participants" className="formulaire">
            <input type="hidden" name="id" value={rdv.id} />
            <label>Objet<input name="titre" defaultValue={rdv.titre} maxLength={120} /></label>
            <label>Modalité<select name="modalite" defaultValue={rdv.modalite}>{Object.entries(MODALITES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Lieu<input name="lieu" defaultValue={rdv.lieu ?? ""} maxLength={200} /></label>
            <label>Lien de visio<input name="lienVisio" type="url" defaultValue={rdv.lienVisio ?? ""} /></label>
            <label>Message<textarea name="message" defaultValue={rdv.message ?? ""} rows={2} maxLength={1000} /></label>
          </FormulaireAction>
        </details>
        <details className="carte"><summary>Reporter (proposer de nouveaux créneaux)</summary>
          <FormulaireAction action={reporterAction} bouton="Reporter et prévenir les participants" className="formulaire">
            <input type="hidden" name="id" value={rdv.id} />
            <ChoixCreneaux suggestions={sug} />
            <label>Motif (facultatif)<input name="motif" maxLength={300} /></label>
          </FormulaireAction>
        </details>
        <details className="carte"><summary>Supprimer le rendez-vous</summary>
          <FormulaireAction action={annulerAction} bouton="Supprimer et prévenir les participants" secondaire className="formulaire">
            <input type="hidden" name="id" value={rdv.id} />
            <label>Motif (transmis aux participants)<input name="motif" required maxLength={300} /></label>
          </FormulaireAction>
        </details>
      </>}

      <h2>Historique</h2>
      <ol className="frise">{[...rdv.historique].reverse().map((h, i) => <li key={i}><time dateTime={h.le}>{new Date(h.le).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</time><strong>{h.action}</strong><span>{h.par}{h.detail ? ` : ${h.detail}` : ""}</span></li>)}</ol>
    </main>
  );
}

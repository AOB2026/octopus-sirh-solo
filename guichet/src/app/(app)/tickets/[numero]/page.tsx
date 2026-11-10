import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { lireTicket } from "@/lib/tickets-db";
import { referentiel, urlSirh } from "@/lib/sirh";
import { LIBELLE_ACTION, TYPES, frDate, type Action, type DonneesCycle, type RapportRobot, type TypeTicket } from "@/lib/tickets";
import { BadgeStatut } from "@/components/statut";
import { Formulaire } from "@/components/formulaire";
import { ChampsCycle } from "@/components/champs-cycle";
import { action, commentaire } from "../../../actions";

const quand = (d: Date) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });
const AVEC_TEXTE: Partial<Record<Action, string>> = { rejeter: "Motif du rejet", clore: "Réponse apportée au demandeur", clore_manuellement: "Ce qui a été fait dans le SIRH" };

export default async function Ticket({ params, searchParams }: { params: Promise<{ numero: string }>; searchParams: Promise<{ cree?: string }> }) {
  const u = await exigerSession();
  const numero = decodeURIComponent((await params).numero);
  const x = await lireTicket(await getDb(), u, numero);
  if (!x) notFound();
  const { ticket: t, fil, actions } = x;
  const type = t.type as TypeTicket;
  const cycle = type === "cycle_horaire" ? (t.donnees as DonneesCycle) : null;
  const rapport = t.rapportRobot as RapportRobot | null;
  const refSirh = actions.includes("corriger") && cycle ? await referentiel(u.idSirh) : null;
  const sirh = urlSirh();
  const simples = actions.filter((a) => !(a in AVEC_TEXTE) && a !== "corriger");
  return (
    <main>
      <p><Link href="/">← Retour aux demandes</Link></p>
      <h1>{t.numero} · {t.titre}</h1>
      <p><BadgeStatut statut={t.statut} /> {t.traitePar === "robot" && <span className="badge robot">Traité par le robot</span>} <span className="sous-titre">{TYPES[type]?.libelle}</span></p>
      {(await searchParams).cree === "1" && <p className="succes" role="status">Demande enregistrée.{TYPES[type]?.automatisable ? " Le robot la contrôle dans le SIRH : rechargez la page dans quelques instants pour voir le résultat." : " Un gestionnaire RH va la prendre en charge."}</p>}
      {t.statut === "a_executer" && <p className="info" role="status">Demande validée : le robot l'applique dans le SIRH à son prochain passage (moins d'une minute en général). Rechargez la page pour suivre.</p>}

      <section className="carte">
        <dl className="fiche">
          <dt>Demandeur</dt><dd>{t.demandeur}</dd>
          <dt>Créée le</dt><dd>{quand(t.creeLe)}</dd>
          <dt>Échéance visée</dt><dd>{frDate(t.echeance)}</dd>
          {t.traitant && <><dt>Gestionnaire RH</dt><dd>{t.traitant}</dd></>}
          {cycle && <>
            <dt>Cycle demandé</dt><dd><strong>{cycle.libelleCycle}</strong> ({cycle.codeCycle})</dd>
            <dt>Date d'effet</dt><dd>{frDate(cycle.dateEffet)}</dd>
            <dt>Motif</dt><dd>{cycle.motif}</dd>
            <dt>Collaborateurs</dt><dd>{cycle.collaborateurs.map((c, i) => <span key={c.id}>{i > 0 && ", "}{sirh && u.role === "RH_ADMIN" ? <a href={`${sirh}/collaborateurs/${c.id}`} target="_blank" rel="noopener noreferrer">{c.nom}</a> : c.nom}</span>)}</dd>
          </>}
          {!cycle && <><dt>Demande</dt><dd style={{ whiteSpace: "pre-wrap" }}>{t.description}</dd></>}
          {t.reponse && <><dt>{t.statut === "rejete" ? "Motif du rejet" : "Réponse"}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{t.reponse}</dd></>}
          {t.clotureLe && <><dt>Close le</dt><dd>{quand(t.clotureLe)}</dd></>}
        </dl>
      </section>

      {rapport && (
        <section className="carte" aria-label="Compte rendu du robot">
          <h2 style={{ marginTop: 0 }}>Compte rendu du robot <span className={`badge ${rapport.issue === "ok" ? "vert" : rapport.issue === "refus" ? "orange" : "rouge"}`}>{rapport.phase === "controle" ? "Contrôle" : "Exécution"} : {rapport.issue === "ok" ? "conforme" : rapport.issue === "refus" ? "refusé par le SIRH" : "SIRH injoignable"}</span></h2>
          <p>{rapport.resume}</p>
          {rapport.details.length > 0 && <ul>{rapport.details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
          {rapport.alertes.length > 0 && <><p className="sous-titre">Points d'attention signalés par le SIRH :</p><ul>{rapport.alertes.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
        </section>
      )}

      {actions.length > 0 && (
        <section>
          <h2>Actions</h2>
          <div className="boutons">
            {simples.map((a) => (
              <Formulaire key={a} action={action} bouton={LIBELLE_ACTION[a]} className="" variante={a === "annuler" ? "danger" : a === "valider" ? undefined : "secondaire"}>
                <input type="hidden" name="numero" value={t.numero} /><input type="hidden" name="action" value={a} />
              </Formulaire>
            ))}
          </div>
          {actions.includes("corriger") && cycle && (
            refSirh ? (
              <Formulaire action={action} bouton={LIBELLE_ACTION.corriger} className="carte formulaire">
                <h3>Corriger la demande</h3>
                <input type="hidden" name="numero" value={t.numero} /><input type="hidden" name="action" value="corriger" />
                <ChampsCycle refSirh={refSirh} valeurs={cycle} />
              </Formulaire>
            ) : <p className="erreur" role="alert">Le SIRH est injoignable : la correction sera possible dans une minute (rechargez la page).</p>
          )}
          {(Object.keys(AVEC_TEXTE) as Action[]).filter((a) => actions.includes(a)).map((a) => (
            <Formulaire key={a} action={action} bouton={LIBELLE_ACTION[a]} className="carte formulaire" variante={a === "rejeter" ? "danger" : undefined}>
              <input type="hidden" name="numero" value={t.numero} /><input type="hidden" name="action" value={a} />
              <label>{AVEC_TEXTE[a]}<textarea name="texte" maxLength={1000} required /></label>
            </Formulaire>
          ))}
        </section>
      )}

      <h2>Suivi de la demande</h2>
      <ol className="fil">
        {fil.map((e) => { const d = (e.detail ?? {}) as { details?: string[]; alertes?: string[] }; return (
          <li key={e.id} className={e.auteur}>
            <span className="meta">{quand(e.creeLe)} · {e.nom}</span>
            <div style={{ whiteSpace: "pre-wrap" }}>{e.message}</div>
            {e.auteur === "robot" && ((d.details?.length ?? 0) > 0) && <ul>{d.details!.slice(0, 20).map((x, i) => <li key={i}>{x}</li>)}</ul>}
          </li>
        ); })}
      </ol>
      <Formulaire action={commentaire} bouton="Ajouter un message" className="carte formulaire" variante="secondaire" vider>
        <input type="hidden" name="numero" value={t.numero} />
        <label>Message<textarea name="message" maxLength={1000} required style={{ minHeight: 64 }} /></label>
      </Formulaire>
    </main>
  );
}

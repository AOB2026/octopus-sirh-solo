import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { getEntretien, type Acteur } from "@/lib/performance-db";
import { COULEUR_STATUT, LIBELLE_OBJECTIF, LIBELLE_STATUT, LIBELLE_TYPE, SECTIONS, libelleNote, objectifEnRetard, type StatutEntretien, type StatutObjectif, type TypeEntretien } from "@/lib/performance";
import { frDate } from "@/lib/gta";
import { FormulaireEntretien, FormulaireObjectif, FormulaireSignature, Reouverture } from "../../formulaires";

export const dynamic = "force-dynamic";
const dateHeure = (d: Date) => d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });

export default async function Fiche({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession();
  const { id } = await params;
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const x = Number(id) ? await getEntretien(db, a, Number(id)) : null;
  if (!x) notFound();
  const { e, camp, c, manager, estManager, modifiable, signable, masque, objectifs } = x;
  const st = e.statut as StatutEntretien;
  const rh = s.role === "RH_ADMIN";
  const verrouille = st === "soumis" || st === "signe";
  return (
    <main>
      <p className="fil"><Link href="/performance">← Mes entretiens</Link></p>
      <div className="page-entete"><h1>{c.prenom} {c.nom}</h1><span className={`badge ${COULEUR_STATUT[st]}`}>{LIBELLE_STATUT[st]}</span></div>
      <p className="sous-titre">{LIBELLE_TYPE[camp.typeEntretien as TypeEntretien]} · {camp.intitule} · {c.poste} ({c.service}) · Manager : {manager} · avant le {frDate(camp.dateFin)}</p>
      {verrouille && <p><a className="btn secondaire" href={`/api/performance/entretien/${e.id}`}>Télécharger le compte rendu (PDF)</a></p>}
      {masque && <div className="vide">Votre manager prépare l'entretien. Le compte rendu sera visible ici dès qu'il vous sera soumis pour signature.</div>}

      {modifiable && (<>
        <p className="estimation">Vous pouvez enregistrer un brouillon autant de fois que nécessaire. Une fois soumis, l'entretien n'est plus modifiable.</p>
        <FormulaireEntretien d={{ id: e.id, dateEntretien: e.dateEntretien ?? "", noteGlobale: e.noteGlobale, ref, valeurs: { bilanPeriode: e.bilanPeriode ?? "", evaluationCompetences: e.evaluationCompetences ?? "", souhaitsEvolution: e.souhaitsEvolution ?? "", besoinsFormation: e.besoinsFormation ?? "", syntheseManager: e.syntheseManager ?? "" } }} />
      </>)}

      {!modifiable && !masque && (<>
        <section className="carte"><p style={{ margin: 0 }}><strong>Date de l'entretien :</strong> {e.dateEntretien ? frDate(e.dateEntretien) : "—"} · <strong>Note globale :</strong> {e.noteGlobale ? `${e.noteGlobale}/4 — ${libelleNote(e.noteGlobale)}` : "—"}</p></section>
        {SECTIONS.map((sec) => (
          <section key={sec.cle} className="carte"><h2 style={{ marginTop: 0 }}>{sec.titre}</h2><p style={{ whiteSpace: "pre-line", margin: 0 }}>{e[sec.cle] || "—"}</p></section>))}
      </>)}

      {e.commentaireCollaborateur && <section className="carte"><h2 style={{ marginTop: 0 }}>Commentaire du collaborateur</h2><p style={{ whiteSpace: "pre-line", margin: 0 }}>{e.commentaireCollaborateur}</p></section>}
      {st === "soumis" && !signable && <p className="estimation">Soumis par le manager le {e.soumisLe ? dateHeure(e.soumisLe) : "—"} — en attente de la signature du collaborateur.</p>}
      {st === "signe" && <p className="succes">Signé : manager le {e.soumisLe ? dateHeure(e.soumisLe) : "—"}, collaborateur le {e.signeLe ? dateHeure(e.signeLe) : "—"}.</p>}
      {signable && (<><h2>Signer l'entretien</h2><FormulaireSignature id={e.id} /></>)}
      {rh && verrouille && camp.statut === "Ouverte" && <div style={{ margin: "12px 0" }}><Reouverture id={e.id} /></div>}

      {!masque && (<>
        <h2>Objectifs fixés lors de l'entretien</h2>
        {objectifs.length === 0 ? <div className="vide">Aucun objectif lié à cet entretien.</div> : (
          <ul className="liste-simple">{objectifs.map((o) => (
            <li key={o.id}><strong>{o.intitule}</strong><span>échéance {frDate(o.echeance)} · {o.avancement} %</span>
              <span className={`badge ${o.statut === "atteint" ? "vert" : objectifEnRetard(o, ref) ? "rouge" : "bleu"}`}>{objectifEnRetard(o, ref) ? "En retard" : LIBELLE_OBJECTIF[o.statut as StatutObjectif]}</span></li>))}</ul>)}
        {(estManager || rh) && camp.statut === "Ouverte" && !(e.idCollaborateur === s.idCollaborateur && !rh) && (<><h2>Fixer un objectif</h2><FormulaireObjectif idCollaborateur={e.idCollaborateur} idEntretien={e.id} /></>)}
      </>)}
    </main>
  );
}

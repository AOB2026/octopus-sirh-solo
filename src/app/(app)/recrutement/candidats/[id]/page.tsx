import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq, ne, and } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { getCandidat, type Acteur } from "@/lib/recrutement-db";
import { COULEUR_ETAPE, ETAPES_RH, LIBELLE_ETAPE, etapeSuivante, ACTIVES_ETAPES, type Etape } from "@/lib/recrutement";
import { frDate } from "@/lib/gta";
import { ActionsDossier, CaseTache, ClotureEntretien, FormulaireEntretien, FormulaireFicheCandidat, FormulaireNote } from "../../formulaires";

export const dynamic = "force-dynamic";
const dateHeure = (d: Date) => d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });

export default async function Fiche({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession();
  const { id } = await params;
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const x = Number(id) ? await getCandidat(db, a, Number(id)) : null;
  if (!x) notFound();
  const { c, o, adequation: ad, notes, historique, entretiens, taches } = x;
  const rh = s.role === "RH_ADMIN";
  const etape = c.etape as Etape;
  const active = (ACTIVES_ETAPES as string[]).includes(etape) && o.statut === "Publiée";
  const suiv = etapeSuivante(etape);
  const interlocuteurs = (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs)
    .where(and(ne(collaborateurs.statut, "sorti"), ne(collaborateurs.profilAcces, "COLLABORATEUR"))).orderBy(asc(collaborateurs.nom))).map((m) => ({ valeur: String(m.id), libelle: `${m.nom} ${m.prenom}` }));
  const faites = taches.filter((t) => t.fait).length;
  return (
    <main>
      <p className="fil"><Link href="/recrutement">← Pipeline</Link> · <Link href={`/recrutement/offres/${o.id}`}>{o.intitule}</Link></p>
      <div className="page-entete"><h1>{c.prenom} {c.nom}</h1><span className={`badge ${COULEUR_ETAPE[etape]}`}>{LIBELLE_ETAPE[etape]}</span></div>
      <p className="sous-titre">Candidat au poste « {o.intitule} » · source : {c.source}{c.email ? ` · ${c.email}` : ""}{c.telephone ? ` · ${c.telephone}` : ""}</p>
      {c.cvUrl && <p><a className="btn secondaire" href={c.cvUrl} target="_blank" rel="noopener noreferrer">Ouvrir le CV</a></p>}
      {etape === "refuse" && <p className="erreur">Candidature refusée — motif : {c.motifRefus}</p>}

      {active && (
        <section className="carte"><h2 style={{ marginTop: 0 }}>Faire avancer le dossier</h2>
          {suiv === "entretien_planifie" && <p className="estimation">Pour passer à « Entretien planifié », planifiez un entretien ci-dessous.</p>}
          <ActionsDossier id={c.id} suivante={suiv} libelleSuivante={suiv ? `Passer à « ${LIBELLE_ETAPE[suiv]} »` : null} rhSeul={suiv !== null && ETAPES_RH.includes(suiv)} estRH={rh} />
        </section>
      )}

      <section className="carte"><h2 style={{ marginTop: 0 }}>Adéquation au poste</h2>
        {ad.score === null ? <p className="estimation">Aucune compétence attendue n'est renseignée sur l'offre.</p> : (<>
          <p><strong>{ad.score} %</strong> des compétences attendues sont couvertes.</p>
          <p>{ad.couvertes.map((k) => <span key={k} className="badge vert" style={{ marginRight: 6 }}>✓ {k}</span>)}{ad.manquantes.map((k) => <span key={k} className="badge orange" style={{ marginRight: 6 }}>Manque : {k}</span>)}</p></>)}
      </section>

      {(etape === "preselectionne" || etape === "entretien_planifie") && active && (<><h2>Planifier un entretien</h2><FormulaireEntretien id={c.id} interlocuteurs={interlocuteurs} defaut={String(o.idManager ?? interlocuteurs[0]?.valeur ?? "")} /></>)}
      {entretiens.length > 0 && (<><h2>Entretiens</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table><thead><tr><th>Date</th><th>Heure</th><th>Interlocuteur</th><th>Lieu</th><th>Statut</th><th></th></tr></thead>
          <tbody>{entretiens.map((e) => (
            <tr key={e.e.id}><td>{frDate(e.e.dateEntretien)}</td><td>{e.e.heure}</td><td>{e.interviewer ? `${e.interviewer.prenom} ${e.interviewer.nom}` : "—"}</td><td>{e.e.lieu ?? "—"}</td>
              <td><span className={`badge ${e.e.statut === "realise" ? "vert" : e.e.statut === "annule" ? "gris" : "orange"}`}>{e.e.statut === "realise" ? "Réalisé" : e.e.statut === "annule" ? "Annulé" : "Planifié"}</span></td>
              <td>{e.e.statut === "planifie" && <ClotureEntretien id={e.e.id} />}</td></tr>))}</tbody></table></div></>)}

      <h2>Notes d'évaluation</h2>
      <p className="estimation">Visibles uniquement des RH et du manager responsable de l'offre.</p>
      {notes.length === 0 ? <div className="vide">Aucune note.</div> : (
        <ul className="liste-simple">{notes.map((n) => (
          <li key={n.n.id}><span><strong>{n.auteur?.prenom ? `${n.auteur.prenom} ${n.auteur.nom}` : n.auteur?.email ?? "—"}</strong> · {dateHeure(n.n.creeLe)}<br />{n.n.texte}</span></li>))}</ul>)}
      <FormulaireNote id={c.id} />

      {taches.length > 0 && (<>
        <h2>Intégration ({faites}/{taches.length}) {c.dateIntegration && <small style={{ color: "var(--discret)", fontWeight: 400 }}>arrivée le {frDate(c.dateIntegration)}</small>}</h2>
        <div className="boutons" style={{ marginBottom: 10 }}><a className="btn secondaire" href={`/api/recrutement/onboarding/${c.id}`}>Télécharger la fiche d'accueil (PDF)</a></div>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table><thead><tr><th>Tâche</th><th>Responsable</th><th>Échéance</th><th>État</th></tr></thead>
          <tbody>{taches.map((t) => (
            <tr key={t.id}><td>{t.libelle}</td><td>{t.responsable}</td>
              <td>{t.echeance ? <>{frDate(t.echeance)}{!t.fait && t.echeance < ref && <> <span className="badge rouge">En retard</span></>}</> : "—"}</td>
              <td><CaseTache id={t.id} fait={t.fait} libelle={t.libelle} /></td></tr>))}</tbody></table></div></>)}

      <h2>Historique du dossier</h2>
      <ul className="liste-simple">{historique.map((h) => (
        <li key={h.h.id}><span>{h.h.etapeDe ? <>{LIBELLE_ETAPE[h.h.etapeDe as Etape]} → </> : "Création : "}<strong>{LIBELLE_ETAPE[h.h.etapeVers as Etape]}</strong>{h.h.motif ? ` — ${h.h.motif}` : ""}</span><span className="meta">{dateHeure(h.h.creeLe)}{h.auteur?.prenom ? ` · ${h.auteur.prenom} ${h.auteur.nom}` : ""}</span></li>))}</ul>

      {rh && (<><h2>Fiche du candidat</h2><FormulaireFicheCandidat id={c.id} email={c.email ?? ""} telephone={c.telephone ?? ""} cvUrl={c.cvUrl ?? ""} competences={c.competences ?? ""} source={c.source} /></>)}
    </main>
  );
}

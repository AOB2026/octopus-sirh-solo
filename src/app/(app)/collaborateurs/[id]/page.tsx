import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { porteeCollaborateurs, peutVoirSalaire } from "@/lib/droits";
import { getDateReference } from "@/lib/parametres";
import { historique12Mois } from "@/lib/gta-db";
import { historiqueVisites } from "@/lib/visites-db";
import { etatVisite, type TypeVisite } from "@/lib/visites";
import { listerDocuments, CATEGORIES_DOCUMENT, CATEGORIES_MANAGER } from "@/lib/adp-db";
import { TYPES_DOCUMENT } from "@/lib/documents-pdf";
import { supprimer } from "../../adp-actions";
import { FormulairesDocuments } from "./documents";
import { bulletinsDe } from "@/lib/paie-db";
import { affectationsDe } from "@/lib/cycles-db";
import { fmtHeures } from "@/lib/cycles";
import { frDate } from "@/lib/gta";
import { GrilleCycle } from "@/components/grille-cycle";
import { FormulaireAction } from "@/components/formulaire-action";
import { annulerAffectationAction } from "../../cycles-actions";
import { libelleMois } from "@/lib/paie";
import { CourbeNet } from "@/components/graphiques";
import { ageEnAnnees, ancienneteEnMois, libelleAnciennete } from "@/lib/gta";
import { checklistDepart } from "@/lib/offboarding-db";
import { ChecklistDepart } from "../../sorties/checklist";
import { FormulaireSortie } from "../../pilotage/formulaires";
import { historiqueFormation, tableauHabilitations } from "@/lib/formation-db";
import { historiqueEntretiens, listerObjectifs } from "@/lib/performance-db";
import { COULEUR_STATUT, LIBELLE_OBJECTIF, LIBELLE_STATUT, LIBELLE_TYPE, libelleNote, type StatutEntretien, type StatutObjectif, type TypeEntretien } from "@/lib/performance";
import { LIBELLE_ETAT, LIBELLE_INSCRIPTION, type StatutInscription } from "@/lib/formation";

const fr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const BADGE: Record<string, [string, string]> = { soumise: ["En attente", "badge orange"], validee: ["Validée", "badge vert"], refusee: ["Refusée", "badge rouge"], annulee: ["Annulée", "badge gris"] };

export default async function Fiche({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const db = await getDb();
  // La portée est appliquée dans la requête : une fiche hors périmètre est simplement « introuvable ».
  const [c] = await db.select().from(collaborateurs).where(and(eq(collaborateurs.idCollaborateur, id), porteeCollaborateurs(s)));
  if (!c) notFound();
  const [manager] = c.idManager ? await db.select({ nom: collaborateurs.nom, prenom: collaborateurs.prenom, id: collaborateurs.idCollaborateur }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, c.idManager)) : [];
  const voitSalaire = peutVoirSalaire(s, c.idCollaborateur);
  const ref = await getDateReference(db);
  const absences = await historique12Mois(db, c.idCollaborateur, ref.date);
  const acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const docs = await listerDocuments(db, acteur, c.idCollaborateur);
  const bulletins = await bulletinsDe(db, acteur, c.idCollaborateur, 12);
  const cyclesH = await affectationsDe(db, acteur, c.idCollaborateur);
  const cycleCourant = cyclesH.find((x) => x.dateDebut <= ref.date && (!x.dateFin || x.dateFin >= ref.date)) ?? null;
  const eur = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const depart = c.dateSortie ? await checklistDepart(db, acteur, c.idCollaborateur) : [];
  const visites = await historiqueVisites(db, acteur, c.idCollaborateur);
  const etatV = c.typeContrat === "Freelance" || s.role !== "RH_ADMIN" ? null : etatVisite(visites[0] ? { date: visites[0].dateVisite, type: visites[0].type as TypeVisite } : null, ref.date);
  const estSonManager = s.role === "MANAGER" && s.idCollaborateur !== null && s.idCollaborateur !== c.idCollaborateur && c.idManager === s.idCollaborateur;
  const voitDocuments = s.role === "RH_ADMIN" || s.idCollaborateur === c.idCollaborateur || estSonManager;
  const histoF = await historiqueFormation(db, acteur, c.idCollaborateur, ref.date);
  const histoE = await historiqueEntretiens(db, acteur, c.idCollaborateur, 3);
  const objectifsPerso = (await listerObjectifs(db, acteur, { idCollaborateur: c.idCollaborateur })).filter((x) => x.o.statut === "en_cours");
  const habilitationsPerso = (await tableauHabilitations(db, acteur, ref.date)).filter((h) => h.idCollaborateur === c.idCollaborateur);
  const typeVisible = (t: string) => (s.role === "RH_ADMIN" || s.idCollaborateur === c.idCollaborateur || t !== "Maladie" ? t : "Absence");
  const ligne = (l: string, v: React.ReactNode) => (<div className="champ"><dt>{l}</dt><dd>{v}</dd></div>);

  return (
    <main>
      <p><Link href="/collaborateurs">← Retour à la liste</Link></p>
      <h1>{c.prenom} {c.nom}</h1>
      <p className="sous-titre">{c.intitulePoste} · {c.codeService}</p>
      <dl className="carte fiche">
        {ligne("Numéro", c.idCollaborateur)}
        {ligne("E-mail", c.email)}
        {ligne("Date de naissance", `${fr(c.dateNaissance)} (${ageEnAnnees(c.dateNaissance, ref.date)} ans)`)}
        {ligne("Date d'embauche", `${fr(c.dateEmbauche)} (ancienneté : ${libelleAnciennete(ancienneteEnMois(c.dateEmbauche, ref.date))})`)}
        {ligne("Contrat", c.typeContrat)}
        {ligne("Fin de contrat", fr(c.dateFinContrat))}
        {ligne("Classification", c.niveauClassification)}
        {ligne("Temps de travail", `${Math.round(Number(c.tauxTempsTravail) * 100)} %`)}
        {ligne("Manager", manager ? (s.role === "COLLABORATEUR" ? `${manager.prenom} ${manager.nom}` : <Link href={`/collaborateurs/${manager.id}`}>{manager.prenom} {manager.nom}</Link>) : "—")}
        {ligne("Compétences", c.competencesCles?.split("|").join(", ") ?? "—")}
        {voitSalaire && ligne("Salaire brut mensuel", `${Number(c.salaireBrutMensuel).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €`)}
        {voitSalaire && ligne("Solde de congés payés", `${c.soldeCp} j`)}
        {voitSalaire && ligne("Solde de RTT", `${c.soldeRtt} j`)}
      </dl>
      <h2>Absences des 12 derniers mois</h2>
      {absences.length === 0 ? <p className="sous-titre">Aucune absence sur la période.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Type</th><th>Du</th><th>Au</th><th>Jours</th><th>Statut</th></tr></thead>
            <tbody>
              {absences.map((d) => (
                <tr key={d.id}><td>{typeVisible(d.type)}</td><td>{fr(d.dateDebut)}</td><td>{fr(d.dateFin)}</td><td>{Number(d.jours)}</td>
                  <td><span className={BADGE[d.statut][1]}>{BADGE[d.statut][0]}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {etatV && (
        <>
          <h2>Visite médicale</h2>
          <p>{etatV.derniere ? <>Dernière visite : {fr(etatV.derniere)} ({etatV.type}) · prochaine échéance : {fr(etatV.echeance)}</> : "Aucune visite enregistrée."} <Link href="/visites">Gérer</Link></p>
        </>
      )}
      {(histoE.length > 0 || objectifsPerso.length > 0) && (
        <>
          <h2>Entretiens et objectifs</h2>
          {histoE.length > 0 && (
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
              <thead><tr><th>Entretien</th><th>Année</th><th>Note</th><th>Statut</th><th></th></tr></thead>
              <tbody>{histoE.map((h) => (
                <tr key={h.e.id}><td>{LIBELLE_TYPE[h.camp.typeEntretien as TypeEntretien]}</td><td>{h.camp.annee}</td><td>{libelleNote(h.e.noteGlobale)}</td>
                  <td><span className={`badge ${COULEUR_STATUT[h.e.statut as StatutEntretien]}`}>{LIBELLE_STATUT[h.e.statut as StatutEntretien]}</span></td>
                  <td><Link href={`/performance/entretiens/${h.e.id}`}>Ouvrir</Link></td></tr>))}</tbody>
            </table></div>)}
          {objectifsPerso.length > 0 && (
            <ul className="liste-simple">{objectifsPerso.map((x) => (<li key={x.o.id}><strong>{x.o.intitule}</strong><span>{x.o.avancement} % · échéance {fr(x.o.echeance)}</span><span className="badge bleu">{LIBELLE_OBJECTIF[x.o.statut as StatutObjectif]}</span></li>))}</ul>)}
        </>
      )}
      {histoF && (
        <>
          <h2>Formation</h2>
          <div className="grille" style={{ marginBottom: 12 }}>
            <div className="kpi"><div className="kpi-valeur">{histoF.heures3ans.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h</div><div className="kpi-libelle">de formation suivies sur les 3 dernières années</div></div>
            <div className="kpi ok"><div className="kpi-valeur">{histoF.realisees.length}</div><div className="kpi-libelle">formation{histoF.realisees.length > 1 ? "s" : ""} suivie{histoF.realisees.length > 1 ? "s" : ""}</div></div>
            <div className="kpi alerte"><div className="kpi-valeur">{histoF.ecarts.length}</div><div className="kpi-libelle">compétence{histoF.ecarts.length > 1 ? "s" : ""} sans formation associée</div></div>
          </div>
          {histoF.realisees.length + histoF.aVenir.length + histoF.enAttente.length === 0 ? <p className="sous-titre">Aucune formation enregistrée. <Link href="/formation">Voir le catalogue</Link>.</p> : (
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
              <thead><tr><th>Formation</th><th>Date</th><th>Durée</th><th>Organisme</th><th>Domaine</th>{s.role === "RH_ADMIN" && <th>Coût</th>}<th>Statut</th></tr></thead>
              <tbody>
                {[...histoF.aVenir.map((l) => ({ ...l, etat: "À venir" })), ...histoF.realisees.map((l) => ({ ...l, etat: "Suivie" })), ...histoF.enAttente.map((l) => ({ ...l, etat: LIBELLE_INSCRIPTION[l.i.statut as StatutInscription] }))].map((l) => (
                  <tr key={l.i.id}><td><Link href={`/formation/${l.f.id}`}>{l.f.intitule}</Link></td><td>{fr(l.s.dateDebut)}</td><td>{Number(l.f.dureeHeures)} h</td><td>{l.f.organisme}</td><td>{l.f.domaine}</td>
                    {s.role === "RH_ADMIN" && <td>{Number(l.f.coutUnitaire).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}</td>}
                    <td><span className={`badge ${l.etat === "Suivie" ? "vert" : l.etat === "À venir" ? "bleu" : "orange"}`}>{l.etat}</span></td></tr>
                ))}
              </tbody>
            </table></div>
          )}
          {(histoF.couvertes.length > 0 || histoF.ecarts.length > 0) && (
            <p style={{ marginTop: 10 }}><strong>Compétences clés et formation :</strong> {histoF.couvertes.map((x) => <span key={x} className="badge vert" style={{ marginRight: 4 }}>{x} ✓</span>)}{histoF.ecarts.map((x) => <span key={x} className="badge orange" style={{ marginRight: 4 }}>{x} : à développer</span>)}</p>
          )}
          {habilitationsPerso.length > 0 && (
            <>
              <h3 style={{ marginTop: 14 }}>Habilitations obligatoires</h3>
              <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
                <thead><tr><th>Habilitation</th><th>Obtenue le</th><th>Expire le</th><th>Statut</th></tr></thead>
                <tbody>{habilitationsPerso.map((h) => (<tr key={h.idHabilitation}><td>{h.habilitation}</td><td>{fr(h.dateObtention)}</td><td>{fr(h.dateExpiration)}</td><td><span className={`badge ${h.etat === "valide" ? "vert" : h.etat === "a_renouveler" ? "orange" : h.etat === "expiree" ? "rouge" : "gris"}`}>{LIBELLE_ETAT[h.etat]}</span></td></tr>))}</tbody>
              </table></div>
            </>
          )}
        </>
      )}
      {bulletins.length > 0 && (
        <>
          <h2>Bulletins de paie (12 derniers mois)</h2>
          {s.role === "RH_ADMIN" && c.typeContrat !== "Freelance" && <p className="boutons"><Link href={`/paie/dossiers/${c.idCollaborateur}`}>Dossier de paie</Link></p>}
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
            <table>
              <thead><tr><th>Période</th><th>Brut</th><th>Net à payer</th><th></th></tr></thead>
              <tbody>
                {bulletins.map((b) => (
                  <tr key={b.id}><td>{libelleMois(b.annee, b.mois)}</td><td>{eur(b.brut)} €</td><td><strong>{eur(b.net)} €</strong></td>
                    <td>{b.idDocument && <a href={`/api/documents/${b.idDocument}`}>Télécharger le PDF</a>}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 16 }}>Évolution du salaire net</h3>
          <CourbeNet titre={`Évolution du salaire net de ${c.prenom} ${c.nom}`} points={[...bulletins].reverse().map((b) => ({ libelle: `${String(b.mois).padStart(2, "0")}/${String(b.annee).slice(2)}`, net: b.net }))} />
        </>
      )}
      {cyclesH.length > 0 && (
        <>
          <h2>Cycle horaire</h2>
          {cycleCourant ? <><p><strong>{cycleCourant.libelle}</strong> <span className="badge bleu">{cycleCourant.code}</span> · {fmtHeures(cycleCourant.heures)} par semaine en moyenne · depuis le {frDate(cycleCourant.dateDebut)}</p><GrilleCycle semaines={cycleCourant.semaines} titre="Cycle horaire en vigueur" /></> : <p className="sous-titre">Aucun cycle en vigueur à la date du jour.</p>}
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Historique des cycles (défilement horizontal possible)">
            <table>
              <thead><tr><th>Cycle</th><th>Du</th><th>Au</th><th>Motif</th><th>Origine</th><th></th></tr></thead>
              <tbody>
                {cyclesH.map((x, i) => (
                  <tr key={x.id}><td>{x.libelle} <span className="badge bleu">{x.code}</span></td><td>{frDate(x.dateDebut)}</td><td>{x.dateFin ? frDate(x.dateFin) : "en cours"}</td><td>{x.motif}</td>
                    <td><span className={`badge ${x.origine === "robot" ? "vert" : "gris"}`}>{x.origine === "robot" ? "Robot" : x.origine === "initial" ? "Initial" : "Saisie RH"}{x.reference ? ` · ${x.reference}` : ""}</span></td>
                    <td>{s.role === "RH_ADMIN" && i === 0 && cyclesH.length > 1 && <FormulaireAction action={annulerAffectationAction} bouton="Annuler ce changement" secondaire className="formulaire-ligne"><input type="hidden" name="idAffectation" value={x.id} /></FormulaireAction>}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {voitDocuments && (
        <>
          <h2>Documents du dossier</h2>
          {docs.length === 0 ? <p className="sous-titre">Aucun document dans ce dossier.</p> : (
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
              <table>
                <thead><tr><th>Document</th><th>Catégorie</th><th>Date du document</th><th>Ajouté le</th><th>Taille</th><th></th></tr></thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td><a href={`/api/documents/${d.id}`}>{d.nomFichier}</a>{d.genere && <> <span className="badge gris">généré</span></>}</td>
                      <td>{d.categorie}</td>
                      <td>{d.dateDocument ? fr(d.dateDocument) : "—"}</td>
                      <td>{fr(d.creeLe.toISOString().slice(0, 10))}</td>
                      <td>{d.tailleOctets < 1024 * 1024 ? `${Math.max(1, Math.round(d.tailleOctets / 1024))} Ko` : `${(d.tailleOctets / 1048576).toFixed(1).replace(".", ",")} Mo`}</td>
                      <td>{s.role === "RH_ADMIN" && (
                        <form action={supprimer}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="idCollaborateur" value={c.idCollaborateur} /><button type="submit" className="secondaire">Supprimer</button></form>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(s.role === "RH_ADMIN" || estSonManager) && <FormulairesDocuments peutGenerer={s.role === "RH_ADMIN"} idCollaborateur={c.idCollaborateur} categories={s.role === "RH_ADMIN" ? [...CATEGORIES_DOCUMENT] : [...CATEGORIES_MANAGER]} types={Object.entries(TYPES_DOCUMENT).map(([k, v]) => [k, v.libelle] as [string, string])} />}
        </>
      )}
      {s.role === "RH_ADMIN" && (
        <>
          <h2>Sortie du collaborateur</h2>
          {c.dateSortie && <p className="sous-titre">Sortie déclarée le {fr(c.dateSortie)}{c.motifSortie ? ` — ${c.motifSortie}` : ""}.</p>}
          <FormulaireSortie id={c.idCollaborateur} sortieDeclaree={!!c.dateSortie} />
        </>
      )}
      {depart.length > 0 && (
        <>
          <h2>Checklist de départ</h2>
          <ChecklistDepart idCollaborateur={c.idCollaborateur} dateRef={ref.date} taches={depart.map((t) => ({ id: t.id, libelle: t.libelle, responsable: t.responsable, echeance: t.echeance, fait: t.fait, editable: s.role === "RH_ADMIN" || t.responsable === "Manager" }))} />
        </>
      )}
    </main>
  );
}

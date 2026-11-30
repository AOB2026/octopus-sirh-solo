import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, infosPersonnelles, declarations } from "@/db/schema";
import { desc } from "drizzle-orm";
import { organisationDe } from "@/lib/organisation";
import { etatMobilite } from "@/lib/mobilite-db";
import { MODES, type Mode } from "@/lib/mobilite";
import { SITUATIONS, STATUTS_DECL, TYPES_DECL, estTypeDecl, resumeDeclaration, type StatutDecl } from "@/lib/declarations";
import { exigerSession } from "@/lib/session";
import { historiqueAffectations, positionDe, positionsDisponibles } from "@/lib/entree-lot80-db";
import { MOTIFS_AFFECTATION } from "@/lib/entree-lot80";
import { affecterPositionAction } from "../../entree/actions-lot80";
import { FormulaireAction as FormulaireActionLot80 } from "@/components/formulaire-action";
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
import { ChecklistParCategorie } from "../../sorties/checklist";
import { CATEGORIES_TACHE } from "@/lib/offboarding";
import { FormulaireSortie } from "../../pilotage/formulaires";
import { historiqueFormation, tableauHabilitations } from "@/lib/formation-db";
import { historiqueEntretiens, listerObjectifs } from "@/lib/performance-db";
import { COULEUR_STATUT, LIBELLE_OBJECTIF, LIBELLE_STATUT, LIBELLE_TYPE, libelleNote, type StatutEntretien, type StatutObjectif, type TypeEntretien } from "@/lib/performance";
import { LIBELLE_ETAT, LIBELLE_INSCRIPTION, type StatutInscription } from "@/lib/formation";

const fr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const BADGE: Record<string, [string, string]> = { soumise: ["En attente", "badge orange"], validee: ["Validée", "badge vert"], refusee: ["Refusée", "badge rouge"], annulee: ["Annulée", "badge gris"] };

const ONGLETS = { synthese: "Synthèse", carriere: "Historique carrière", remuneration: "Historique rémunération", conges: "Congés et présence", perso: "Infos personnelles", documents: "Documents", competences: "Compétences et évolution", performance: "Performance" } as const;
type Onglet = keyof typeof ONGLETS;

export default async function Fiche({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string }> }) {
  const s = await exigerSession();
  const id = Number((await params).id);
  const ongletDemande = (await searchParams).onglet ?? "synthese";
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
  const soi = s.idCollaborateur === c.idCollaborateur;
  const voitPerso = s.role === "RH_ADMIN" || soi;
  const visibles: Onglet[] = (Object.keys(ONGLETS) as Onglet[]).filter((o) =>
    o === "remuneration" ? voitSalaire : o === "perso" ? voitPerso : o === "documents" ? voitDocuments : o === "performance" ? (s.role === "RH_ADMIN" || soi || estSonManager) : true);
  const onglet: Onglet = (visibles as string[]).includes(ongletDemande) ? (ongletDemande as Onglet) : "synthese";
  const org = organisationDe(c);
  const mob = await etatMobilite(db, c.idCollaborateur);
  const [ip] = voitPerso ? await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, c.idCollaborateur)) : [];
  const decls = voitPerso ? await db.select().from(declarations).where(eq(declarations.idCollaborateur, c.idCollaborateur)).orderBy(desc(declarations.creeLe)) : [];
  const contrats = docs.filter((d) => d.categorie === "Contrat" || d.categorie === "Avenant");
  const posActuelle = await positionDe(db, c.idCollaborateur);
  const affectations = await historiqueAffectations(db, c.idCollaborateur);
  const dispo = s.role === "RH_ADMIN" && c.statut !== "sorti" ? await positionsDisponibles(db) : [];
  const carriere = [
    ...affectations.map((x) => ({ date: x.dateEffet, titre: x.codeAncien ? `Changement de position : ${x.motif}` : "Affectation à une position", detail: `${x.codeAncien ? `${x.codeAncien} → ` : ""}${x.codePoste}${x.commentaire ? ` · ${x.commentaire}` : ""}` })),
    { date: c.dateEmbauche, titre: "Embauche", detail: `${c.typeContrat} · ${c.intitulePoste} · ${c.niveauClassification} · service ${c.codeService}` },
    ...contrats.map((d) => ({ date: d.dateDocument ?? d.creeLe.toISOString().slice(0, 10), titre: d.categorie, detail: d.nomFichier })),
    ...cyclesH.map((x) => ({ date: x.dateDebut, titre: "Cycle horaire", detail: `${x.libelle} (${x.code})${x.motif ? ` · ${x.motif}` : ""}` })),
    ...decls.filter((d) => d.statut === "appliquee" && (d.type === "nom" || d.type === "situation")).map((d) => ({ date: (d.traiteLe ?? d.creeLe).toISOString().slice(0, 10), titre: estTypeDecl(d.type) ? TYPES_DECL[d.type].libelle : d.type, detail: resumeDeclaration(d.type, d.donnees, false) })),
    ...(c.dateFinContrat ? [{ date: c.dateFinContrat, titre: "Fin de contrat prévue", detail: c.typeContrat }] : []),
    ...(c.dateSortie ? [{ date: c.dateSortie, titre: "Sortie", detail: c.motifSortie ?? "" }] : []),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const bulletinsAsc = [...bulletins].reverse();

  return (
    <main>
      {s.role !== "COLLABORATEUR" && <p><Link href="/collaborateurs">← Retour à la liste</Link></p>}
      <h1>{c.prenom} {ip?.nomUsage ? `${ip.nomUsage} (${c.nom})` : c.nom}</h1>
      <p className="sous-titre">{c.intitulePoste} · {c.codeService} · {org.etablissement} · {org.societe}</p>
      {s.idCollaborateur === c.idCollaborateur && <p className="boutons"><a className="bouton secondaire" href="/coffre/acces-direct">🔒 Mon coffre-fort</a></p>}
      <nav className="onglets" aria-label="Rubriques du dossier">
        {visibles.map((o) => <Link key={o} href={`/collaborateurs/${c.idCollaborateur}?onglet=${o}`} aria-current={o === onglet ? "page" : undefined}>{ONGLETS[o]}</Link>)}
      </nav>
      <h2 className="sr-only">{ONGLETS[onglet]}</h2>
      {onglet === "synthese" && <>
      <dl className="carte fiche">
        {ligne("Numéro (matricule)", c.idCollaborateur)}
        {ligne("E-mail", c.email)}
        {ligne("Âge", `${ageEnAnnees(c.dateNaissance, ref.date)} ans`)}
        {ligne("Date d'embauche", `${fr(c.dateEmbauche)} (ancienneté : ${libelleAnciennete(ancienneteEnMois(c.dateEmbauche, ref.date))})`)}
        {ligne("Code poste (position)", posActuelle ? (s.role === "RH_ADMIN" ? <Link href={`/entree/postes/${posActuelle.id}`}>{posActuelle.code} · {posActuelle.intitule}</Link> : `${posActuelle.code} · ${posActuelle.intitule}`) : "Aucune position rattachée")}
        {ligne("Contrat", c.typeContrat)}
        {ligne("Fin de contrat", fr(c.dateFinContrat))}
        {ligne("Classification", `${c.niveauClassification} (${org.csp})`)}
        {ligne("Temps de travail", `${Math.round(Number(c.tauxTempsTravail) * 100)} %`)}
        {ligne("Manager", manager ? (s.role === "COLLABORATEUR" ? `${manager.prenom} ${manager.nom}` : <Link href={`/collaborateurs/${manager.id}`}>{manager.prenom} {manager.nom}</Link>) : "—")}
        {ligne("Établissement", org.etablissement)}
        {ligne("Société · BU", `${org.societe} · ${org.bu}`)}
        {ligne("Cycle horaire", cycleCourant ? `${cycleCourant.libelle} (${fmtHeures(cycleCourant.heures)}/sem.)` : "—")}
        {voitSalaire && ligne("Solde de congés payés", `${c.soldeCp} j`)}
        {voitSalaire && ligne("Solde de RTT", `${c.soldeRtt} j`)}
        {ligne("Mode de déplacement", <>{mob.valide ? `${MODES[mob.valide.mode as Mode]?.libelle ?? mob.valide.mode}${MODES[mob.valide.mode as Mode]?.douce ? " (mobilité douce)" : ""}` : "Non déclaré"}{voitSalaire && mob.valide ? ` · prime ${Number(mob.valide.montantMensuel).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € par mois depuis le ${fr(mob.valide.dateEffet)}` : ""}{mob.enAttente ? ` · nouveau choix en attente : ${MODES[mob.enAttente.mode as Mode]?.libelle}` : ""}{soi && <> · <Link href="/mobilite">modifier</Link></>}</>)}
      </dl>
      {s.role === "RH_ADMIN" && c.statut !== "sorti" && (
        <details className="carte" id="changer-position">
          <summary><strong>{posActuelle ? "Modifier le code poste" : "Rattacher à une position"}</strong></summary>
          <p className="sous-titre">{posActuelle ? `Position actuelle : ${posActuelle.code}. Le motif du changement est obligatoire ; l'ancienne position redevient à pourvoir et le changement apparaît dans l'historique carrière.` : "Choisissez une position à pourvoir."}</p>
          {dispo.length === 0 ? <p className="vide">Aucune position à pourvoir : créez une position dans le module Entrées.</p> : (
            <FormulaireActionLot80 action={affecterPositionAction} bouton={posActuelle ? "Enregistrer le changement" : "Rattacher"} className="formulaire">
              <input type="hidden" name="idCollaborateur" value={c.idCollaborateur} />
              <label>Nouvelle position<select name="idPoste" required defaultValue=""><option value="" disabled>Choisir…</option>{dispo.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.intitule} · {x.codeService} · {x.etablissement}</option>)}</select></label>
              <label>Motif{posActuelle ? " (obligatoire)" : ""}<select name="motif" required={!!posActuelle} defaultValue="">{posActuelle ? <option value="" disabled>Choisir…</option> : <option value="">Affectation initiale</option>}{MOTIFS_AFFECTATION.map((m) => <option key={m}>{m}</option>)}</select></label>
              <label>Précision (obligatoire si « Autre »)<input name="motifAutre" maxLength={80} /></label>
              <label>Commentaire (facultatif)<input name="commentaire" maxLength={300} /></label>
              <label>Date d&apos;effet<input type="date" name="dateEffet" defaultValue={ref.date} required /></label>
            </FormulaireActionLot80>
          )}
        </details>
      )}
      <p className="boutons">{visibles.filter((o) => o !== "synthese").map((o) => <Link key={o} className="btn secondaire petit" href={`/collaborateurs/${c.idCollaborateur}?onglet=${o}`}>{ONGLETS[o]} →</Link>)}</p>
      {etatV && (
        <>
          <h3>Visite médicale</h3>
          <p>{etatV.derniere ? <>Dernière visite : {fr(etatV.derniere)} ({etatV.type}) · prochaine échéance : {fr(etatV.echeance)}</> : "Aucune visite enregistrée."} <Link href="/visites">Gérer</Link></p>
        </>
      )}
      </>}
      {onglet === "carriere" && <>
        <ol className="frise">{carriere.map((e, i) => <li key={i}><time dateTime={e.date}>{fr(e.date)}</time><strong>{e.titre}</strong><span>{e.detail}</span></li>)}</ol>
      </>}
      {onglet === "remuneration" && <>
        <dl className="carte fiche">
          {ligne("Salaire brut mensuel de base", `${Number(c.salaireBrutMensuel).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €`)}
          {ligne("Salaire brut annuel (base × 12)", `${(Number(c.salaireBrutMensuel) * 12).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} €`)}
          {ligne("Classification", `${c.niveauClassification} · ${Math.round(Number(c.tauxTempsTravail) * 100)} %`)}
        </dl>
        {bulletins.length === 0 && <p className="sous-titre">Aucun bulletin sur les 12 derniers mois.</p>}
      </>}
      {onglet === "conges" && <>
      <dl className="carte fiche">
        {voitSalaire && ligne("Solde de congés payés", `${c.soldeCp} j`)}
        {voitSalaire && ligne("Solde de RTT", `${c.soldeRtt} j`)}
        {ligne("Temps de travail", `${Math.round(Number(c.tauxTempsTravail) * 100)} %`)}
      </dl>
      <p className="boutons">{soi ? <><Link href="/absences">Poser une absence</Link><Link href="/gta/journee">Mes temps</Link></> : s.role !== "COLLABORATEUR" && <Link href={`/gta/journee?c=${c.idCollaborateur}`}>Temps de la personne (GTA)</Link>}</p>
      <h3>Absences des 12 derniers mois</h3>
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
      </>}
      {onglet === "performance" && histoE.length === 0 && objectifsPerso.length === 0 && <p className="sous-titre">Aucun entretien ni objectif en cours.</p>}
      {onglet === "performance" && (histoE.length > 0 || objectifsPerso.length > 0) && (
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
      {onglet === "competences" && <>
        <h2>Compétences clés</h2>
        <p>{c.competencesCles ? c.competencesCles.split("|").map((x) => <span key={x} className="badge bleu" style={{ marginRight: 4 }}>{x}</span>) : "Non renseignées."}</p>
        <p className="sous-titre">Niveau de formation initiale : {c.niveauFormation ?? "—"}{s.role !== "COLLABORATEUR" && <> · <Link href="/competences">Cartographie des compétences</Link></>}</p>
      </>}
      {onglet === "competences" && histoF && (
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
      {onglet === "remuneration" && bulletins.length > 0 && (
        <>
          <h2>Bulletins de paie (12 derniers mois)</h2>
          {s.role === "RH_ADMIN" && c.typeContrat !== "Freelance" && <p className="boutons"><Link href={`/paie/dossiers/${c.idCollaborateur}`}>Dossier de paie</Link></p>}
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
            <table>
              <thead><tr><th>Période</th><th>Brut</th><th>Net à payer</th><th></th></tr></thead>
              <tbody>
                {bulletins.map((b) => (
                  <tr key={b.id}><td>{libelleMois(b.annee, b.mois)}</td><td>{eur(b.brut)} €</td><td><strong>{eur(b.net)} €</strong></td>
                    <td>{b.idDocument && <a href={`/api/documents/${b.idDocument}`}>Télécharger le PDF</a>}<> · <a href={`/api/paie/bulletins/${b.id}/explique`}>Version expliquée</a></></td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 16 }}>Évolution du salaire net</h3>
          <CourbeNet titre={`Évolution du salaire net de ${c.prenom} ${c.nom}`} points={[...bulletins].reverse().map((b) => ({ libelle: `${String(b.mois).padStart(2, "0")}/${String(b.annee).slice(2)}`, net: b.net }))} />
        </>
      )}
      {onglet === "conges" && cyclesH.length > 0 && (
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
      {onglet === "documents" && voitDocuments && (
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
      {onglet === "carriere" && s.role === "RH_ADMIN" && (
        <>
          <h2>Sortie du collaborateur</h2>
          {c.dateSortie && <p className="sous-titre">Sortie déclarée le {fr(c.dateSortie)}{c.motifSortie ? ` — ${c.motifSortie}` : ""}.</p>}
          <FormulaireSortie id={c.idCollaborateur} sortieDeclaree={!!c.dateSortie} typeContrat={c.typeContrat} />
        </>
      )}
      {onglet === "carriere" && depart.length > 0 && (
        <>
          <h2>Checklist de départ</h2>
          <ChecklistParCategorie categories={CATEGORIES_TACHE} idCollaborateur={c.idCollaborateur} dateRef={ref.date} taches={depart.map((t) => ({ id: t.id, libelle: t.libelle, responsable: t.responsable, echeance: t.echeance, fait: t.fait, editable: s.role === "RH_ADMIN" || t.responsable === "Manager", categorie: t.categorie }))} />
        </>
      )}
      {onglet === "perso" && <>
        <dl className="carte fiche">
          {ligne("Nom de naissance", c.nom)}
          {ligne("Nom d'usage", ip?.nomUsage ?? "—")}
          {ligne("Date de naissance", `${fr(c.dateNaissance)} (${ageEnAnnees(c.dateNaissance, ref.date)} ans)`)}
          {ligne("Adresse", ip?.adresse ? `${ip.adresse}, ${ip.codePostal ?? ""} ${ip.ville ?? ""}` : "Non renseignée")}
          {ligne("Téléphone", ip?.telephone ?? "Non renseigné")}
          {ligne("E-mail personnel", ip?.emailPerso ?? "Non renseigné")}
          {ligne("Situation familiale", ip?.situationFamiliale ? (SITUATIONS as Record<string, string>)[ip.situationFamiliale] ?? ip.situationFamiliale : "Non renseignée")}
          {ligne("Enfants", ip?.enfants ?? 0)}
          {ligne("Personne à prévenir", ip?.contactUrgence ?? "Non renseignée")}
        </dl>
        <p className="boutons">{soi && <Link href="/demandes/declarations">Déclarer un changement</Link>}{s.role === "RH_ADMIN" && c.typeContrat !== "Freelance" && <Link href={`/paie/dossiers/${c.idCollaborateur}`}>Dossier de paie (RIB, n° de sécurité sociale)</Link>}</p>
        {decls.length > 0 && <>
          <h3>Déclarations</h3>
          <ul className="liste-simple">{decls.map((d) => <li key={d.id}><div><strong>{estTypeDecl(d.type) ? TYPES_DECL[d.type].libelle : d.type}</strong> <span className="badge gris">{STATUTS_DECL[d.statut as StatutDecl]}</span> <small>· {d.creeLe.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</small><p className="sous-titre">{resumeDeclaration(d.type, d.donnees, false)}</p></div></li>)}</ul>
        </>}
      </>}
    </main>
  );
}

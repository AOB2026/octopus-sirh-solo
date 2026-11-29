import Link from "next/link";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { candidatsEligibles, classifications, listerContrats, listerEmplois, listerPositions, listerPostes, postesAPourvoir } from "@/lib/entree-db";
import { fourchette, GRILLE, niveauGrille, STATUTS_CONTRAT, type StatutContrat } from "@/lib/entree";
import { ETABLISSEMENTS, SOCIETES } from "@/lib/organisation";
import { FormulaireContrat } from "./formulaire-contrat";
import { CreationEmploi } from "./creation-emploi";
import { AjoutPosition } from "./ajout-position";
import { statutPosteAction, supprimerPositionAction } from "./actions";
import { creerOffreDepuisPositionAction } from "./actions-lot80";

export const dynamic = "force-dynamic";
const annuel = (m: string | null) => (m ? `${Math.round(Number(m) * 12).toLocaleString("fr-FR")} €` : "—");
const COUL: Record<string, string> = { creation: "bleu", ouvert: "orange", pourvu: "vert", ferme: "gris", attente_rh: "orange", attente_manager: "orange", attente_rrh: "orange", attente_salarie: "bleu", signe: "vert", profil_cree: "vert", refuse: "rouge", annule: "gris" };
const STATUT_POSITION: Record<string, string> = { ouvert: "À pourvoir", pourvu: "Pourvue", ferme: "Fermée" };
const VUES = ["emplois", "positions", "pourvoir", "grille", "contrats"];
type F = { vue?: string; statut?: string; service?: string; q?: string; poste?: string; grille?: string; emploi?: string; societe?: string; manager?: string };

/** Module Entrée : codes emploi, codes positions, grille de rémunération et contrats d'embauche (lots 51, 63, 65). */
export default async function Entree({ searchParams }: { searchParams: Promise<F> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER"), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const f = await searchParams, rh = s.role === "RH_ADMIN";
  const vue = !rh ? "contrats" : f.vue === "postes" || f.vue === "creer" ? "emplois" : VUES.includes(f.vue ?? "") ? f.vue! : "emplois";
  const tousEmplois = rh ? await listerEmplois(db) : [];
  const tousPostes = await listerPostes(db);
  const contrats = await listerContrats(db, a);
  const services = [...new Set(tousPostes.map((x) => x.p.codeService))].sort();
  const collabs = rh ? (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, statut: collaborateurs.statut }).from(collaborateurs)).sort((x, y) => x.nom.localeCompare(y.nom)) : [];
  const optCollab = collabs.filter((c) => c.statut !== "sorti").map((m) => ({ valeur: String(m.id), libelle: `${m.nom} ${m.prenom} (${m.id})` }));
  const ouverts = tousPostes.filter((x) => x.p.statut === "ouvert");
  const aPourvoir = rh ? await postesAPourvoir(db) : [];
  const enCours = new Set(contrats.filter((c) => !["refuse", "annule"].includes(c.c.statut)).map((c) => c.c.idPoste));
  const classes = rh ? await classifications(db) : [];
  const nbPositions = tousPostes.filter((x) => x.p.statut !== "ferme").length;
  // Manager proposé pour une nouvelle position : titulaire d'une position de l'emploi du manager
  const titulaireDe = new Map<number, number>();
  for (const x of tousPostes) if (x.eId && x.p.idTitulaire && x.p.statut === "pourvu" && !titulaireDe.has(x.eId)) titulaireDe.set(x.eId, x.p.idTitulaire);
  const emplois = vue === "emplois" ? await listerEmplois(db, { q: f.q, service: f.service, grille: f.grille }) : [];
  const positions = vue === "positions" ? await listerPositions(db, { emploi: f.emploi, societe: f.societe, manager: f.manager, service: f.service, statut: f.statut, q: f.q }) : [];
  const managersPositions = [...new Map(tousPostes.filter((x) => x.p.idManagerPoste && x.mNom).map((x) => [x.p.idManagerPoste!, `${x.mNom} ${x.mPrenom}`])).entries()].sort((x, y) => x[1].localeCompare(y[1]));
  const qs = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1])).toString();
  return (
    <main className="page-large">
      <h1>Entrées</h1>
      {rh && <nav className="onglets" aria-label="Entrées">
        <Link href="/entree" aria-current={vue === "emplois" ? "page" : undefined}>Codes Emploi ({tousEmplois.length})</Link>
        <Link href="/entree?vue=positions" aria-current={vue === "positions" ? "page" : undefined}>Codes Positions ({nbPositions})</Link>
        <Link href="/entree?vue=pourvoir" aria-current={vue === "pourvoir" ? "page" : undefined}>Positions à pourvoir ({aPourvoir.length})</Link>
        <Link href="/entree?vue=grille" aria-current={vue === "grille" ? "page" : undefined}>Grille Rémunération</Link>
        <Link href="/entree?vue=contrats" aria-current={vue === "contrats" ? "page" : undefined}>Contrats ({contrats.length})</Link>
      </nav>}
      {vue === "emplois" && rh && <>
        <CreationEmploi services={services} classes={classes} ouvrir={f.vue === "creer"} emplois={tousEmplois.map((x) => ({ id: x.e.id, code: x.e.code, intitule: x.e.intitule, service: x.e.codeService, classification: x.e.niveauClassification, typeContrat: x.e.typeContrat, grille: x.e.codeGrille, idManager: x.e.idEmploiManager,
          fiche: x.e.fiche ?? { mission: "", activites: "", competences: "", conditions: "" } }))} />
        <form className="filtres" method="get">
          <input type="search" name="q" defaultValue={f.q} placeholder="Code ou intitulé" aria-label="Rechercher un emploi" />
          <select name="service" defaultValue={f.service ?? ""} aria-label="Service"><option value="">Tous les services</option>{services.map((x) => <option key={x}>{x}</option>)}</select>
          <select name="grille" defaultValue={f.grille ?? ""} aria-label="Code grille"><option value="">Tous les codes grille</option>{GRILLE.map((g) => <option key={g.code} value={g.code}>{g.code} · {g.libelle}</option>)}</select>
          <button type="submit">Filtrer</button>
          <a className="btn secondaire" href="/api/entree/emplois" download>Exporter en Excel</a>
        </form>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Codes emploi"><table>
          <thead><tr><th>Code emploi</th><th>Intitulé</th><th>Service · BU</th><th>Classification</th><th>Code grille</th><th>Positions</th><th>Manager (emploi)</th><th>Ajouter une position</th></tr></thead>
          <tbody>{emplois.map((x) => { const g = niveauGrille(x.e.codeGrille); return (
            <tr key={x.e.id}><td><Link href={`/entree/emplois/${x.e.id}`}><strong>{x.e.code}</strong></Link></td><td>{x.e.intitule}</td><td>{x.e.codeService} · {x.e.bu}</td><td>{x.e.niveauClassification}<br /><small>{x.e.csp}</small></td>
              <td><Link href={`/entree?vue=grille#grille-${g.code}`} title={`${g.libelle} : ${fourchette(g)}`}><span className="badge">{g.code}</span></Link></td>
              <td>{x.positions}<br /><small>{`${x.occupees} occupée(s)${x.aPourvoir ? ` · ${x.aPourvoir} à pourvoir` : ""}`}</small></td>
              <td>{x.manager ? <Link href={`/entree/emplois/${x.manager.id}`}>{x.manager.code}<br /><small>{x.manager.intitule}</small></Link> : "—"}</td>
              <td className="centre"><AjoutPosition emploi={{ id: x.e.id, code: x.e.code, intitule: x.e.intitule, service: x.e.codeService, classification: x.e.niveauClassification, typeContrat: x.e.typeContrat, grille: `${g.code} · ${fourchette(g)}`, salaireDefaut: g.min }}
                etablissements={ETABLISSEMENTS} managers={optCollab} salaries={optCollab} managerDefaut={x.e.idEmploiManager && titulaireDe.get(x.e.idEmploiManager) ? String(titulaireDe.get(x.e.idEmploiManager)) : undefined} /></td></tr>); })}</tbody>
        </table></div>
      </>}
      {vue === "positions" && rh && <>
        <form className="filtres" method="get">
          <input type="hidden" name="vue" value="positions" />
          <input type="search" name="q" defaultValue={f.q} placeholder="Code, intitulé ou titulaire" aria-label="Rechercher une position" />
          <select name="emploi" defaultValue={f.emploi ?? ""} aria-label="Code emploi"><option value="">Tous les codes emploi</option>{tousEmplois.map((x) => <option key={x.e.id} value={x.e.code}>{x.e.code} · {x.e.intitule}</option>)}</select>
          <select name="societe" defaultValue={f.societe ?? ""} aria-label="Entreprise"><option value="">Toutes les entreprises</option>{SOCIETES.map((x) => <option key={x}>{x}</option>)}</select>
          <select name="manager" defaultValue={f.manager ?? ""} aria-label="Manager"><option value="">Tous les managers</option>{managersPositions.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          <select name="service" defaultValue={f.service ?? ""} aria-label="Service"><option value="">Tous les services</option>{services.map((x) => <option key={x}>{x}</option>)}</select>
          <select name="statut" defaultValue={f.statut ?? ""} aria-label="Statut"><option value="">Tous les statuts</option>{Object.entries(STATUT_POSITION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <button type="submit">Filtrer</button>
          <a className="btn secondaire" href={`/api/entree/positions?${qs({ emploi: f.emploi, societe: f.societe, manager: f.manager, service: f.service, statut: f.statut, q: f.q })}`} download>Exporter en Excel</a>
        </form>
        <p className="sous-titre">{`${positions.length} position(s)${positions.length > 200 ? " : 200 premières affichées, l'export Excel les contient toutes" : ""}.`}</p>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Codes positions"><table>
          <thead><tr><th>Code position</th><th>Code emploi</th><th>Intitulé</th><th>Entreprise</th><th>Établissement</th><th>Manager</th><th>Titulaire</th><th>Statut</th><th>Action</th></tr></thead>
          <tbody>{positions.slice(0, 200).map((x) => (
            <tr key={x.p.id}><td><Link href={`/entree/postes/${x.p.id}`}><strong>{x.p.code}</strong></Link></td><td>{x.eId ? <Link href={`/entree/emplois/${x.eId}`}>{x.eCode}</Link> : "—"}</td><td>{x.p.intitule}</td><td>{x.societe}</td><td>{x.p.etablissement}</td>
              <td>{x.mPrenom ? `${x.mPrenom} ${x.mNom}` : "—"}</td><td>{x.titulaire ?? "—"}</td><td><span className={`badge ${COUL[x.p.statut]}`}>{STATUT_POSITION[x.p.statut]}</span></td>
              <td>{x.p.statut !== "pourvu" && <form action={statutPosteAction.bind(null, x.p.id, x.p.statut === "ouvert" ? "ferme" : "ouvert")}><button type="submit" className="secondaire petit">{x.p.statut === "ouvert" ? "Fermer" : "Rouvrir"}</button></form>}</td></tr>))}</tbody>
        </table></div>
      </>}
      {vue === "pourvoir" && rh && <>
        <p className="sous-titre">Positions ouvertes sans salarié rattaché (jamais pourvues, créées sans salarié, ou dont le titulaire est sorti).</p>
        {aPourvoir.length === 0 ? <p className="vide">Aucune position à pourvoir.</p> : <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Positions à pourvoir"><table className="large">
          <thead><tr><th>Code position</th><th>Code emploi</th><th>Intitulé</th><th>Service</th><th>Établissement</th><th>Classification</th><th>Salaire (annuel brut)</th><th>Manager</th><th></th><th>Supprimer</th></tr></thead>
          <tbody>{aPourvoir.map((x) => <tr key={x.p.id}><td><Link href={`/entree/postes/${x.p.id}`}><strong>{x.p.code}</strong></Link></td><td>{x.eId ? <Link href={`/entree/emplois/${x.eId}`}>{x.eCode}</Link> : "—"}</td><td>{x.p.intitule}</td><td>{x.p.codeService}</td><td>{x.p.etablissement}</td><td>{x.p.niveauClassification}</td><td>{annuel(x.p.salaireReference)}</td><td>{x.mPrenom ? `${x.mPrenom} ${x.mNom}` : "—"}</td>
            <td><div className="boutons"><form action={creerOffreDepuisPositionAction}><input type="hidden" name="idPoste" value={x.p.id} /><button type="submit" className="petit">Créer une offre de recrutement</button></form><Link className="btn secondaire petit" href={`/entree?vue=contrats&poste=${x.p.id}#nouveau-contrat`}>Préparer un contrat</Link></div></td>
            <td className="centre">{enCours.has(x.p.id) ? <span className="discret" title="Un contrat est en cours sur cette position">—</span> : <form action={supprimerPositionAction}><input type="hidden" name="id" value={x.p.id} /><button type="submit" className="bouton-corbeille" aria-label={`Supprimer la position ${x.p.code}`} title="Supprimer la position">🗑</button></form>}</td></tr>)}</tbody>
        </table></div>}
      </>}
      {vue === "grille" && rh && <>
        <p className="sous-titre">Grille interne de rémunération (salaire annuel brut, base temps plein)</p>
        <div className="carte">{GRILLE.map((g) => { const l = tousEmplois.filter((x) => x.e.codeGrille === g.code); return (
          <section key={g.code} id={`grille-${g.code}`} className="grille-niveau" aria-label={`Code grille ${g.code}`}>
            <span className={`grille-code${g.code === 10 ? " direction" : ""}`}>{g.code}</span>
            <div><strong>{g.libelle}</strong> · {fourchette(g)} · <small>{g.repere}</small>
              {l.length === 0 ? <p className="vide">Aucun code emploi.</p> : <ul className="liste-virgules">{l.map((x) => <li key={x.e.id}><Link href={`/entree/emplois/${x.e.id}`}>{x.e.code}</Link> {x.e.intitule} <small>({x.positions})</small></li>)}</ul>}</div>
          </section>); })}</div>
      </>}
      {vue === "contrats" && <>
        {contrats.length === 0 ? <p className="vide">Aucun contrat.</p> : (
          <ul className="liste-simple">{contrats.map((x) => (
            <li key={x.c.id}><div><Link href={`/entree/contrats/${x.c.id}`}><strong>{x.c.prenom} {x.c.nom}</strong></Link> · {x.code} {x.intitule} · {x.c.typeContrat} au {x.c.dateDebut.split("-").reverse().join("/")}</div>
              <span className={`badge ${COUL[x.c.statut]}`}>{STATUTS_CONTRAT[x.c.statut as StatutContrat]}</span></li>))}</ul>
        )}
        {rh && <>
          <h2 id="nouveau-contrat">Nouveau contrat</h2>
          {ouverts.length === 0 ? <p>Aucune position à pourvoir : ajoutez une position à un code emploi.</p> :
            <FormulaireContrat initial={Number(f.poste) || undefined} postes={ouverts.map((x) => ({ id: x.p.id, code: x.p.code, intitule: x.p.intitule, typeContrat: x.p.typeContrat, salaire: x.p.salaireReference ? Number(x.p.salaireReference) : null,
              csp: x.p.csp, classification: x.p.niveauClassification, service: x.p.codeService, etablissement: x.p.etablissement, manager: x.mPrenom ? `${x.mPrenom} ${x.mNom}` : null }))} candidats={await candidatsEligibles(db)} />}
        </>}
      </>}
    </main>
  );
}

import Link from "next/link";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { candidatsEligibles, listerContrats, listerPostes } from "@/lib/entree-db";
import { STATUTS_CONTRAT, STATUTS_POSTE, TYPES_CONTRAT, type StatutContrat } from "@/lib/entree";
import { ETABLISSEMENTS } from "@/lib/organisation";
import { FormulaireAction } from "@/components/formulaire-action";
import { FormulaireContrat } from "./formulaire-contrat";
import { creerPosteAction, dupliquerPosteAction, statutPosteAction } from "./actions";

export const dynamic = "force-dynamic";
const COUL: Record<string, string> = { ouvert: "orange", pourvu: "vert", ferme: "gris", attente_rh: "orange", attente_manager: "orange", attente_rrh: "orange", attente_salarie: "bleu", signe: "vert", profil_cree: "vert", refuse: "rouge", annule: "gris" };

/** Module Entrée (lot 51) : référentiel des postes et contrats d'embauche. */
export default async function Entree({ searchParams }: { searchParams: Promise<{ vue?: string; statut?: string; service?: string; q?: string }> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER"), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const f = await searchParams, vue = f.vue === "contrats" || s.role === "MANAGER" ? "contrats" : "postes";
  const rh = s.role === "RH_ADMIN";
  const tousPostes = await listerPostes(db);
  const postes = await listerPostes(db, { statut: f.statut, service: f.service, q: f.q });
  const contrats = await listerContrats(db, a);
  const services = [...new Set(tousPostes.map((x) => x.p.codeService))].sort();
  const managers = rh ? (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs)).sort((x, y) => x.nom.localeCompare(y.nom)) : [];
  const ouverts = tousPostes.filter((x) => x.p.statut === "ouvert");
  return (
    <main>
      <h1>Entrées</h1>
      <p className="sous-titre">Postes, contrats d&apos;embauche et circuit de signature : validation RH → validation du manager → signature du RRH → signature électronique du salarié → création du profil.</p>
      {rh && <nav className="onglets" aria-label="Entrées"><Link href="/entree" aria-current={vue === "postes" ? "page" : undefined}>Postes ({tousPostes.length})</Link><Link href="/entree?vue=contrats" aria-current={vue === "contrats" ? "page" : undefined}>Contrats ({contrats.length})</Link></nav>}
      {vue === "postes" && rh && <>
        <form className="filtres" method="get">
          <input type="search" name="q" defaultValue={f.q} placeholder="Code ou intitulé" aria-label="Rechercher un poste" />
          <select name="statut" defaultValue={f.statut ?? ""} aria-label="Statut"><option value="">Tous les statuts</option>{Object.entries(STATUTS_POSTE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select name="service" defaultValue={f.service ?? ""} aria-label="Service"><option value="">Tous les services</option>{services.map((x) => <option key={x}>{x}</option>)}</select>
          <button type="submit">Filtrer</button>
        </form>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Postes"><table>
          <thead><tr><th>Code</th><th>Intitulé</th><th>Service · BU</th><th>Établissement</th><th>CSP</th><th>Manager du poste</th><th>Statut</th><th></th></tr></thead>
          <tbody>{postes.slice(0, 150).map((x) => (
            <tr key={x.p.id}><td><strong>{x.p.code}</strong></td><td>{x.p.intitule}</td><td>{x.p.codeService} · {x.p.bu}</td><td>{x.p.etablissement}</td><td>{x.p.csp}<br /><small>{x.p.niveauClassification}</small></td>
              <td>{x.mPrenom ? `${x.mPrenom} ${x.mNom}` : "—"}</td><td><span className={`badge ${COUL[x.p.statut]}`}>{STATUTS_POSTE[x.p.statut as keyof typeof STATUTS_POSTE]}</span></td>
              <td className="boutons"><form action={dupliquerPosteAction.bind(null, x.p.id)}><button type="submit" className="secondaire petit" aria-label={`Dupliquer le poste ${x.p.code}`}>Dupliquer</button></form>
                {x.p.statut !== "pourvu" && <form action={statutPosteAction.bind(null, x.p.id, x.p.statut === "ouvert" ? "ferme" : "ouvert")}><button type="submit" className="secondaire petit">{x.p.statut === "ouvert" ? "Fermer" : "Rouvrir"}</button></form>}</td></tr>))}</tbody>
        </table></div>
        <h2>Créer un poste</h2>
        <FormulaireAction action={creerPosteAction} bouton="Créer le poste" vider className="carte formulaire large">
          <div className="deux-colonnes">
            <label>Intitulé<input name="intitule" required /></label>
            <label>Service<select name="codeService" required>{services.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Code poste (vide = automatique)<input name="code" placeholder="ex. RH-014" /></label>
            <label>Établissement<select name="etablissement">{ETABLISSEMENTS.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Classification<input name="niveauClassification" required placeholder="Employé N2, TAM N1, Cadre…" /></label>
            <label>Type de contrat<select name="typeContrat">{TYPES_CONTRAT.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Salaire de référence (€)<input name="salaireReference" inputMode="decimal" /></label>
            <label>Manager du poste<select name="idManagerPoste" defaultValue=""><option value="">Aucun</option>{managers.map((m) => <option key={m.id} value={m.id}>{m.prenom} {m.nom}</option>)}</select></label>
          </div>
        </FormulaireAction>
      </>}
      {vue === "contrats" && <>
        {contrats.length === 0 ? <p className="vide">Aucun contrat.</p> : (
          <ul className="liste-simple">{contrats.map((x) => (
            <li key={x.c.id}><div><Link href={`/entree/contrats/${x.c.id}`}><strong>{x.c.prenom} {x.c.nom}</strong></Link> · {x.code} {x.intitule} · {x.c.typeContrat} au {x.c.dateDebut.split("-").reverse().join("/")}</div>
              <span className={`badge ${COUL[x.c.statut]}`}>{STATUTS_CONTRAT[x.c.statut as StatutContrat]}</span></li>))}</ul>
        )}
        {rh && <>
          <h2>Nouveau contrat</h2>
          {ouverts.length === 0 ? <p>Aucun poste ouvert : créez ou rouvrez un poste.</p> :
            <FormulaireContrat postes={ouverts.map((x) => ({ id: x.p.id, code: x.p.code, intitule: x.p.intitule, typeContrat: x.p.typeContrat, salaire: x.p.salaireReference ? Number(x.p.salaireReference) : null }))} candidats={await candidatsEligibles(db)} />}
        </>}
      </>}
    </main>
  );
}

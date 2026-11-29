import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, postes } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { candidatsPipeline, getOffre, type Acteur } from "@/lib/recrutement-db";
import { COULEUR_ETAPE, LIBELLE_ETAPE, decouper, type Etape } from "@/lib/recrutement";
import { frDate } from "@/lib/gta";
import { FormulaireOffre, FormulaireCandidat, StatutOffre } from "../../formulaires";

export const dynamic = "force-dynamic";
const COULEUR: Record<string, string> = { Brouillon: "gris", Publiée: "vert", Pourvue: "bleu", Annulée: "rouge" };

export default async function Fiche({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ creee?: string; existante?: string }> }) {
  const s = await exigerSession();
  const { id } = await params;
  const db = await getDb();
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const x = Number(id) ? await getOffre(db, a, Number(id)) : null;
  if (!x) notFound();
  const { o, manager } = x;
  const sp = await searchParams;
  const eur = (n: string | null) => (n ? `${Math.round(Number(n)).toLocaleString("fr-FR")} €` : null);
  const fourchetteOffre = o.salaireMin && o.salaireMax ? `${eur(o.salaireMin)} – ${eur(o.salaireMax)} brut annuel` : o.salaireMin ? `à partir de ${eur(o.salaireMin)} brut annuel` : null;
  const rh = s.role === "RH_ADMIN";
  const cands = await candidatsPipeline(db, a, { idOffre: o.id });
  let services: { valeur: string; libelle: string }[] = [], managers: { valeur: string; libelle: string }[] = [];
  if (rh) {
    services = (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs).orderBy(asc(collaborateurs.codeService))).map((r) => ({ valeur: r.c, libelle: r.c }));
    managers = (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs).where(and(eq(collaborateurs.profilAcces, "MANAGER"), ne(collaborateurs.statut, "sorti"))).orderBy(asc(collaborateurs.nom))).map((m) => ({ valeur: String(m.id), libelle: `${m.nom} ${m.prenom}` }));
  }
  const clos = o.statut === "Annulée" || o.statut === "Pourvue";
  const { positionsPourOffre } = await import("@/lib/donnees-lot77-db");
  const positions = rh ? await positionsPourOffre(db, o.id) : [];
  const [position] = o.idPoste ? await db.select().from(postes).where(eq(postes.id, o.idPoste)) : [];
  return (
    <main>
      <p className="fil"><Link href="/recrutement/offres">← Offres</Link></p>
      <div className="page-entete"><h1>{o.intitule}</h1><span className={`badge ${COULEUR[o.statut]}`}>{o.statut}</span></div>
      {rh && <p className="boutons"><Link className="bouton" href={`/recrutement/offres/${o.id}/talents`}>IA Talents : profils internes, formations, diffusion</Link></p>}
      {position && <p className="boutons"><Link href={`/entree/postes/${position.id}`} className="badge bleu">{`Position ${position.code} · ${position.intitule} · ${position.statut === "ouvert" ? "à pourvoir" : position.statut === "pourvu" ? "pourvue" : "fermée"}`}</Link></p>}
      <p className="sous-titre">{o.codeService} · {o.typeContrat} · {o.nbPostes} poste{o.nbPostes > 1 ? "s" : ""} · Manager : {manager ? `${manager.prenom} ${manager.nom}` : "à définir"}{o.localisation ? ` · ${o.localisation}` : ""}{fourchetteOffre ? ` · ${fourchetteOffre}` : ""}{o.publieeLe ? ` · publiée le ${frDate(o.publieeLe)}` : ""}</p>
      {sp.creee && <p className="succes" role="status">Offre créée à partir de la position : intitulé, manager, localisation, fourchette de salaire et texte proposé sont repris. Relisez et modifiez librement ci-dessous, puis publiez.</p>}
      {sp.existante && <p className="info" role="status">Une offre pourvoit déjà cette position : la voici.</p>}
      {rh && !clos && (
        <div className="boutons" style={{ marginBottom: 16 }}>
          {o.statut === "Brouillon" && <StatutOffre id={o.id} vers="Publiée" libelle="Publier l'offre" />}
          <StatutOffre id={o.id} vers="Annulée" libelle="Annuler l'offre" danger />
        </div>
      )}
      <section className="carte">
        <h2 style={{ marginTop: 0 }}>Description du poste</h2>
        <p style={{ whiteSpace: "pre-line" }}>{o.description || "Aucune description."}</p>
        {decouper(o.competences).length > 0 && <p>{decouper(o.competences).map((c) => <span key={c} className="badge bleu" style={{ marginRight: 6 }}>{c}</span>)}</p>}
      </section>

      <h2>Candidatures ({cands.length})</h2>
      {cands.length === 0 ? <div className="vide">Aucune candidature pour cette offre.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Candidat</th><th>Source</th><th>Adéquation</th><th>Étape</th></tr></thead>
          <tbody>{cands.map((c) => (
            <tr key={c.c.id}>
              <td><Link href={`/recrutement/candidats/${c.c.id}`}>{c.c.prenom} {c.c.nom}</Link></td>
              <td>{c.c.source}</td>
              <td>{c.adequation.score === null ? "—" : `${c.adequation.score} %`}</td>
              <td><span className={`badge ${COULEUR_ETAPE[c.c.etape as Etape]}`}>{LIBELLE_ETAPE[c.c.etape as Etape]}</span></td>
            </tr>))}</tbody>
        </table></div>
      )}

      {rh && o.statut === "Publiée" && (<><h2>Ajouter un candidat</h2><FormulaireCandidat idOffre={o.id} /></>)}
      {rh && !clos && (<>
        <h2 id="modifier">Modifier l'offre</h2>
        <FormulaireOffre services={services} managers={managers} positions={positions} initial={{ idPoste: o.idPoste ? String(o.idPoste) : "", id: o.id, intitule: o.intitule, codeService: o.codeService, idManager: o.idManager ? String(o.idManager) : "", typeContrat: o.typeContrat, nbPostes: String(o.nbPostes), description: o.description ?? "", competences: o.competences ?? "", localisation: o.localisation ?? "", salaireMin: o.salaireMin ? String(Math.round(Number(o.salaireMin))) : "", salaireMax: o.salaireMax ? String(Math.round(Number(o.salaireMax))) : "" }} />
      </>)}
    </main>
  );
}

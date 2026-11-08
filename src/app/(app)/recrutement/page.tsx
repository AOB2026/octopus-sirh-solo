import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { candidatsPipeline, listerOffres, type Acteur } from "@/lib/recrutement-db";
import { COLONNES, COULEUR_ETAPE, LIBELLE_ETAPE, etapeSuivante, type Etape } from "@/lib/recrutement";
import { OngletsRecrutement } from "./onglets";

export const dynamic = "force-dynamic";

export default async function Pipeline({ searchParams }: { searchParams: Promise<{ offre?: string }> }) {
  const s = await exigerSession();
  if (s.role === "COLLABORATEUR") redirect("/accueil?acces=refuse");
  const { offre } = await searchParams;
  const db = await getDb();
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const idOffre = Number(offre) || undefined;
  const [liste, offres] = await Promise.all([candidatsPipeline(db, a, { idOffre }), listerOffres(db, a)]);
  const rh = s.role === "RH_ADMIN";
  return (
    <main>
      <div className="page-entete"><h1>Recrutement</h1>{rh && <div className="boutons"><Link className="btn" href="/recrutement/offres/nouvelle">Nouvelle offre</Link></div>}</div>
      <OngletsRecrutement actif="pipeline" />
      <form className="filtres" method="get" action="/recrutement">
        <label>Offre
          <select name="offre" defaultValue={offre ?? ""}><option value="">Toutes les offres</option>{offres.filter((o) => o.o.statut !== "Brouillon").map((o) => <option key={o.o.id} value={o.o.id}>{o.o.intitule}</option>)}</select>
        </label>
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      {liste.length === 0 ? <div className="vide">Aucune candidature{idOffre ? " pour cette offre" : ""}. {rh ? "Publiez une offre puis ajoutez des candidats depuis sa fiche." : "Les candidatures de vos offres apparaîtront ici."}</div> : (
        <div className="kanban" role="list" aria-label="Candidatures par étape">
          {COLONNES.map((col) => {
            const cartes = liste.filter((x) => x.c.etape === col);
            return (
              <section key={col} className="kanban-col" role="listitem" aria-label={LIBELLE_ETAPE[col]}>
                <header><span className={`badge ${COULEUR_ETAPE[col]}`}>{LIBELLE_ETAPE[col]}</span><span className="kanban-n">{cartes.length}</span></header>
                {cartes.length === 0 && <p className="kanban-vide">—</p>}
                {cartes.map((x) => {
                  const suiv = etapeSuivante(x.c.etape as Etape);
                  return (
                    <Link key={x.c.id} href={`/recrutement/candidats/${x.c.id}`} className="kanban-carte">
                      <strong>{x.c.prenom} {x.c.nom}</strong>
                      <small>{x.o.intitule}</small>
                      <small>{x.c.source}{x.adequation.score !== null ? ` · adéquation ${x.adequation.score} %` : ""}</small>
                      {suiv && <small className="kanban-suite">Prochaine étape : {LIBELLE_ETAPE[suiv]}</small>}
                    </Link>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}

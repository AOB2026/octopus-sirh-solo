import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { campagnes } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { listerEntretiens, populationCampagne } from "@/lib/performance-db";
import { COULEUR_STATUT, LIBELLE_STATUT, LIBELLE_TYPE, STATUTS_ENTRETIEN, libelleNote, type StatutEntretien, type TypeEntretien } from "@/lib/performance";
import { frDate } from "@/lib/gta";
import { Anneau } from "@/components/graphiques";
import { ActionCampagne } from "../../formulaires";

export const dynamic = "force-dynamic";

export default async function Fiche({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const { id } = await params;
  const db = await getDb();
  const [c] = Number(id) ? await db.select().from(campagnes).where(eq(campagnes.id, Number(id))) : [];
  if (!c) notFound();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const es = await listerEntretiens(db, a, { idCampagne: c.id });
  const pop = c.statut === "Brouillon" ? await populationCampagne(db, c) : null;
  const rep = STATUTS_ENTRETIEN.map((st) => ({ cle: LIBELLE_STATUT[st], n: es.filter((x) => x.e.statut === st).length })).filter((x) => x.n > 0);
  const notes = es.filter((x) => x.e.noteGlobale && (x.e.statut === "soumis" || x.e.statut === "signe"));
  const moyenne = notes.length ? notes.reduce((t, x) => t + (x.e.noteGlobale ?? 0), 0) / notes.length : null;
  return (
    <main>
      <p className="fil"><Link href="/performance/campagnes">← Campagnes</Link></p>
      <div className="page-entete"><h1>{c.intitule}</h1><span className={`badge ${c.statut === "Ouverte" ? "vert" : c.statut === "Clôturée" ? "bleu" : "gris"}`}>{c.statut}</span></div>
      <p className="sous-titre">{LIBELLE_TYPE[c.typeEntretien as TypeEntretien]} · {c.annee} · du {frDate(c.dateDebut)} au {frDate(c.dateFin)} · {c.services ? `services : ${c.services}` : "toute l'entreprise"}</p>
      <div className="boutons" style={{ marginBottom: 16 }}>
        {c.statut === "Brouillon" && <ActionCampagne id={c.id} action="ouvrir" libelle="Ouvrir la campagne" />}
        {c.statut === "Ouverte" && <ActionCampagne id={c.id} action="cloturer" libelle="Clôturer la campagne" danger />}
      </div>
      {pop && <p className="estimation">À l'ouverture, {pop.concernes.length} entretien{pop.concernes.length > 1 ? "s seront créés" : " sera créé"}{pop.sansManager > 0 ? ` (${pop.sansManager} personne${pop.sansManager > 1 ? "s" : ""} sans manager actif ne ser${pop.sansManager > 1 ? "ont" : "a"} pas concernée${pop.sansManager > 1 ? "s" : ""})` : ""}.</p>}
      {es.length > 0 && (
        <div className="grille">
          <section className="carte"><h2 style={{ marginTop: 0 }}>Avancement</h2><Anneau titre="Entretiens par statut" donnees={rep} /></section>
          <div className="kpi"><span>Entretiens signés</span><strong>{Math.round((es.filter((x) => x.e.statut === "signe").length / es.length) * 100)} %</strong><small>{es.filter((x) => x.e.statut === "signe").length} sur {es.length}</small></div>
          <div className="kpi"><span>Note moyenne</span><strong>{moyenne === null ? "—" : moyenne.toFixed(1).replace(".", ",")} / 4</strong><small>{notes.length} entretien{notes.length > 1 ? "s" : ""} évalué{notes.length > 1 ? "s" : ""}</small></div>
        </div>
      )}
      {es.length > 0 && (
        <div className="tableau-defilant" style={{ marginTop: 16 }}><table>
          <thead><tr><th>Collaborateur</th><th>Service</th><th>Note</th><th>Statut</th><th></th></tr></thead>
          <tbody>{es.map((x) => (
            <tr key={x.e.id}><td>{x.c.prenom} {x.c.nom}</td><td>{x.c.service}</td><td>{x.e.statut === "soumis" || x.e.statut === "signe" ? libelleNote(x.e.noteGlobale) : "—"}</td>
              <td><span className={`badge ${COULEUR_STATUT[x.e.statut as StatutEntretien]}`}>{LIBELLE_STATUT[x.e.statut as StatutEntretien]}</span></td>
              <td><Link className="btn secondaire petit" href={`/performance/entretiens/${x.e.id}`}>Ouvrir</Link></td></tr>))}</tbody>
        </table></div>
      )}
    </main>
  );
}

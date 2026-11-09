import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { listerCatalogue, valeursFiltres } from "@/lib/formation-db";
import { frDate } from "@/lib/gta";
import { OngletsFormation } from "./onglets";

export const dynamic = "force-dynamic";
const euros = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const COULEUR_STATUT: Record<string, string> = { "Planifiée": "bleu", "En cours": "vert", "Terminée": "gris", "Annulée": "rouge" };

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ q?: string; domaine?: string; type?: string; organisme?: string; duree?: string; statut?: string }> }) {
  const s = await exigerSession();
  const p = await searchParams;
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const [liste, valeurs] = await Promise.all([listerCatalogue(db, { q: p.q, domaine: p.domaine, type: p.type, organisme: p.organisme, statut: p.statut, dureeMax: Number(p.duree) || undefined }), valeursFiltres(db)]);
  const rh = s.role === "RH_ADMIN";
  const export_ = `/api/formation/export?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][])}`;
  return (
    <main>
      <div className="page-entete">
        <h1>Formation</h1>
        <div className="boutons"><a className="btn secondaire" href={export_}>Exporter en CSV</a>{rh && <Link className="btn" href="/formation/nouvelle">Nouvelle formation</Link>}</div>
      </div>
      <p className="sous-titre">Catalogue des formations internes et externes. Choisissez une session pour demander votre inscription.</p>
      <OngletsFormation actif="catalogue" role={s.role} />
      <form className="filtres" method="get">
        <input name="q" defaultValue={p.q} placeholder="Rechercher une formation" aria-label="Recherche" />
        <select name="domaine" defaultValue={p.domaine ?? ""} aria-label="Domaine"><option value="">Tous les domaines</option>{valeurs.domaines.map((d) => <option key={d}>{d}</option>)}</select>
        <select name="type" defaultValue={p.type ?? ""} aria-label="Type"><option value="">Tous les types</option><option>présentiel</option><option>distanciel</option><option>mixte</option></select>
        <select name="organisme" defaultValue={p.organisme ?? ""} aria-label="Organisme"><option value="">Tous les organismes</option>{valeurs.organismes.map((o) => <option key={o}>{o}</option>)}</select>
        <select name="duree" defaultValue={p.duree ?? ""} aria-label="Durée maximale"><option value="">Toutes durées</option><option value="7">7 h maximum</option><option value="14">14 h maximum</option><option value="21">21 h maximum</option><option value="40">40 h maximum</option></select>
        <select name="statut" defaultValue={p.statut ?? ""} aria-label="Statut"><option value="">Tous les statuts</option><option>Planifiée</option><option>En cours</option><option>Terminée</option><option>Annulée</option></select>
        <button type="submit">Filtrer</button>
      </form>
      <p className="sous-titre">{liste.length} formation{liste.length > 1 ? "s" : ""}</p>
      {liste.length === 0 ? <div className="vide">Aucune formation ne correspond à ces critères.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Formation</th><th>Domaine</th><th>Type</th><th>Durée</th>{rh && <th>Coût</th>}<th>Organisme</th><th>Prochaine session</th><th>Statut</th></tr></thead>
          <tbody>
            {liste.map((f) => {
              const prochaine = f.sessions.find((x) => x.dateFin >= ref);
              return (
                <tr key={f.id}>
                  <td><Link href={`/formation/${f.id}`}><strong>{f.intitule}</strong></Link></td>
                  <td>{f.domaine}</td><td>{f.typeFormation}</td><td>{Number(f.dureeHeures).toLocaleString("fr-FR")} h</td>
                  {rh && <td>{euros(Number(f.coutUnitaire))}</td>}
                  <td>{f.organisme}</td>
                  <td>{prochaine ? frDate(prochaine.dateDebut) : <span style={{ color: "var(--discret)" }}>aucune</span>}</td>
                  <td><span className={`badge ${COULEUR_STATUT[f.statut] ?? "gris"}`}>{f.statut}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
    </main>
  );
}

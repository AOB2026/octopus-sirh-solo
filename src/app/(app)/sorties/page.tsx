import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { suiviSorties } from "@/lib/offboarding-db";
import { frDate } from "@/lib/gta";

export const dynamic = "force-dynamic";

type L = { id: number; nom: string; prenom: string; service: string; poste: string; dateSortie: string; motif: string; faites: number; total: number; enRetard: number; pct: number };
function Tableau({ l }: { l: L[] }) {
  return (
    <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Sorties (défilement horizontal possible)"><table>
      <thead><tr><th>Personne</th><th>Service</th><th>Sortie</th><th>Motif</th><th>Checklist</th><th></th></tr></thead>
      <tbody>{l.map((x) => (
        <tr key={x.id}>
          <td>{x.prenom} {x.nom}<br /><small style={{ color: "var(--discret)" }}>{x.poste}</small></td><td>{x.service}</td><td>{frDate(x.dateSortie)}</td><td>{x.motif || "—"}</td>
          <td>{x.total === 0 ? "—" : <>{x.faites}/{x.total} <span className={`badge ${x.pct === 100 ? "vert" : x.enRetard ? "rouge" : "orange"}`}>{x.pct} %</span>{x.enRetard > 0 && <small> · {x.enRetard} en retard</small>}</>}</td>
          <td><Link className="btn secondaire petit" href={`/collaborateurs/${x.id}`}>Ouvrir le dossier</Link> <Link className="btn secondaire petit" href={`/paie/solde/${x.id}`}>Solde de tout compte</Link></td>
        </tr>))}</tbody>
    </table></div>
  );
}

export default async function Sorties() {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = await getDateReference(db);
  const r = (await suiviSorties(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date))!;
  return (
    <main>
      <h1>Sorties et départs</h1>
      <p className="sous-titre">Suivi de la checklist de départ de chaque collaborateur qui quitte l'entreprise. La sortie se déclare depuis le dossier du collaborateur.</p>
      {r.contratsEchus.length > 0 && (
        <section className="carte" aria-label="Contrats échus à régulariser">
          <h2>Contrats arrivés à échéance ({r.contratsEchus.length})</h2>
          <p className="sous-titre">Ces personnes sont toujours « en poste » alors que leur contrat à durée déterminée est terminé. Déclarez leur sortie pour lancer la checklist de départ.</p>
          <ul className="liste-simple">{r.contratsEchus.slice(0, 15).map((e) => <li key={e.id}><Link href={`/collaborateurs/${e.id}`}>{e.prenom} {e.nom}</Link> <small>({e.service}, {e.type})</small><span className="meta">fin le {frDate(e.fin!)}</span></li>)}</ul>
          {r.contratsEchus.length > 15 && <p className="sous-titre">… et {r.contratsEchus.length - 15} autres.</p>}
        </section>
      )}
      <h2>Départs à venir ({r.aVenir.length})</h2>
      {r.aVenir.length === 0 ? <p className="vide">Aucun départ planifié.</p> : <Tableau l={r.aVenir} />}
      <h2>Départs effectués ({r.effectues.length})</h2>
      {r.effectues.length === 0 ? <p className="vide">Aucun départ enregistré.</p> : <Tableau l={r.effectues} />}
    </main>
  );
}

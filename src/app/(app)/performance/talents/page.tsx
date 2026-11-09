import Link from "next/link";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { matrice9Box, potentielsDe, type Acteur } from "@/lib/performance-db";
import { LIBELLE_PERF, LIBELLE_POTENTIEL, nomCase } from "@/lib/performance";
import { OngletsPerformance } from "../onglets";
import { PotentielSelect } from "../formulaires";

export const dynamic = "force-dynamic";

export default async function Talents({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const s = await exigerSession();
  if (s.role === "COLLABORATEUR") redirect("/accueil?acces=refuse");
  const { service = "" } = await searchParams;
  const db = await getDb();
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const m = (await matrice9Box(db, a, { service: service || undefined }))!;
  const services = s.role === "RH_ADMIN" ? (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs).orderBy(asc(collaborateurs.codeService))).map((x) => x.c) : [];
  const rh = s.role === "RH_ADMIN";
  const tous = [...m.positionnes.map((p) => p.id), ...m.nonEvalues.map((p) => p.id)];
  const pots = await potentielsDe(db, tous);
  return (
    <main>
      <div className="page-entete"><h1>Entretiens et performance</h1></div>
      <OngletsPerformance actif="talents" role={s.role} />
      <p className="estimation">Performance : note globale du dernier entretien soumis ou signé. Potentiel : niveau attribué par les RH. Données confidentielles, réservées aux RH et aux managers (pour leur équipe).</p>
      {rh && (
        <form className="filtres" method="get">
          <label>Service<select name="service" defaultValue={service}><option value="">Tous</option>{services.map((x) => <option key={x}>{x}</option>)}</select></label>
          <button type="submit" className="secondaire">Filtrer</button>
        </form>)}
      <div className="neuf-box" role="table" aria-label="Matrice 9-box">
        {[3, 2, 1].map((pot) => [1, 2, 3].map((perf) => {
          const gens = m.positionnes.filter((p) => p.potentiel === pot && p.performance === perf);
          return (
            <div key={`${pot}-${perf}`} className={`neuf-case n${pot + perf}`} role="cell" aria-label={`${nomCase(pot, perf)} : ${gens.length}`}>
              <header><strong>{nomCase(pot, perf)}</strong><span>{gens.length}</span></header>
              <small>{LIBELLE_POTENTIEL[pot]} · {LIBELLE_PERF[perf]}</small>
              <ul>{gens.map((p) => <li key={p.id}><Link href={`/collaborateurs/${p.id}`}>{p.prenom} {p.nom}</Link></li>)}</ul>
            </div>);
        }))}
      </div>
      <p className="estimation">Axe vertical : potentiel (du plus faible en bas au plus fort en haut). Axe horizontal : performance (de gauche à droite).</p>
      <h2>Personnes non positionnées ({m.nonEvalues.length})</h2>
      {m.nonEvalues.length === 0 ? <div className="vide">Tout le monde est positionné.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Collaborateur</th><th>Raison</th>{rh && <th>Potentiel</th>}</tr></thead>
          <tbody>{m.nonEvalues.map((p) => (<tr key={p.id}><td>{p.prenom} {p.nom}</td><td>{p.raison}</td>{rh && <td><PotentielSelect id={p.id} niveau={pots.get(p.id) ?? null} /></td>}</tr>))}</tbody>
        </table></div>)}
      {rh && m.positionnes.length > 0 && (<>
        <h2>Ajuster le potentiel</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table><thead><tr><th>Collaborateur</th><th>Note</th><th>Potentiel</th></tr></thead>
          <tbody>{m.positionnes.map((p) => (<tr key={p.id}><td>{p.prenom} {p.nom}</td><td>{p.note}/4</td><td><PotentielSelect id={p.id} niveau={p.potentiel} /></td></tr>))}</tbody></table></div></>)}
    </main>
  );
}

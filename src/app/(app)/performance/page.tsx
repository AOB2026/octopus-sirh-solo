import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { listerEntretiens, entretiensATraiter, type Acteur, type VueEntretien } from "@/lib/performance-db";
import { COULEUR_STATUT, LIBELLE_STATUT, LIBELLE_TYPE, libelleNote, type StatutEntretien, type TypeEntretien } from "@/lib/performance";
import { frDate } from "@/lib/gta";
import { OngletsPerformance } from "./onglets";

export const dynamic = "force-dynamic";

function Tableau({ l, colonne }: { l: VueEntretien[]; colonne: "collaborateur" | "manager" }) {
  return (
    <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
      <thead><tr><th>{colonne === "collaborateur" ? "Collaborateur" : "Campagne"}</th><th>Type</th><th>Échéance</th><th>Note</th><th>Statut</th><th></th></tr></thead>
      <tbody>{l.map((x) => (
        <tr key={x.e.id}>
          <td>{colonne === "collaborateur" ? <>{x.c.prenom} {x.c.nom}<br /><small style={{ color: "var(--discret)" }}>{x.c.poste}</small></> : x.camp.intitule}</td>
          <td>{LIBELLE_TYPE[x.camp.typeEntretien as TypeEntretien]}</td>
          <td>{frDate(x.camp.dateFin)}</td>
          <td>{x.e.statut === "soumis" || x.e.statut === "signe" ? libelleNote(x.e.noteGlobale) : "—"}</td>
          <td><span className={`badge ${COULEUR_STATUT[x.e.statut as StatutEntretien]}`}>{LIBELLE_STATUT[x.e.statut as StatutEntretien]}</span></td>
          <td><Link className="btn secondaire petit" href={`/performance/entretiens/${x.e.id}`}>Ouvrir</Link></td>
        </tr>))}</tbody>
    </table></div>
  );
}

export default async function Performance() {
  const s = await exigerSession();
  const db = await getDb();
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const [conduits, miens, trait] = await Promise.all([listerEntretiens(db, a, { role: "manager" }), listerEntretiens(db, a, { role: "collaborateur" }), entretiensATraiter(db, a)]);
  const nb = trait.aConduire.length + trait.aSigner.length;
  return (
    <main>
      <div className="page-entete"><h1>Entretiens et performance</h1></div>
      <OngletsPerformance actif="entretiens" role={s.role} badges={{ entretiens: nb }} />
      {s.role !== "COLLABORATEUR" && (<>
        <h2 style={{ marginTop: 0 }}>Entretiens que je conduis {trait.aConduire.length > 0 && <span className="badge rouge">{trait.aConduire.length} à mener</span>}</h2>
        {conduits.length === 0 ? <div className="vide">Aucun entretien à conduire pour le moment.</div> : <Tableau l={conduits} colonne="collaborateur" />}
      </>)}
      <h2>Mes entretiens {trait.aSigner.length > 0 && <span className="badge rouge">{trait.aSigner.length} à signer</span>}</h2>
      {miens.length === 0 ? <div className="vide">Aucun entretien vous concerne pour le moment.</div> : <Tableau l={miens} colonne="manager" />}
      {s.role === "RH_ADMIN" && <p className="estimation">Les campagnes et le suivi global se trouvent dans l'onglet « Campagnes ».</p>}
    </main>
  );
}

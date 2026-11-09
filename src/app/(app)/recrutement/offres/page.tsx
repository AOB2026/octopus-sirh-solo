import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { listerOffres, type Acteur } from "@/lib/recrutement-db";
import { STATUTS_OFFRE } from "@/lib/recrutement";
import { frDate } from "@/lib/gta";
import { OngletsRecrutement } from "../onglets";

export const dynamic = "force-dynamic";
const COULEUR: Record<string, string> = { Brouillon: "gris", Publiée: "vert", Pourvue: "bleu", Annulée: "rouge" };

export default async function Offres({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  const s = await exigerSession();
  if (s.role === "COLLABORATEUR") redirect("/accueil?acces=refuse");
  const { statut = "" } = await searchParams;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const liste = await listerOffres(await getDb(), a, { statut: statut || undefined });
  const rh = s.role === "RH_ADMIN";
  return (
    <main>
      <div className="page-entete"><h1>Recrutement</h1>{rh && <div className="boutons"><Link className="btn" href="/recrutement/offres/nouvelle">Nouvelle offre</Link></div>}</div>
      <OngletsRecrutement actif="offres" />
      <form className="filtres" method="get">
        <label>Statut<select name="statut" defaultValue={statut}><option value="">Tous</option>{STATUTS_OFFRE.map((x) => <option key={x}>{x}</option>)}</select></label>
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      {liste.length === 0 ? <div className="vide">Aucune offre.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Poste</th><th>Service</th><th>Manager</th><th>Contrat</th><th>Postes</th><th>Candidats</th><th>Publiée le</th><th>Statut</th></tr></thead>
          <tbody>{liste.map((l) => (
            <tr key={l.o.id}>
              <td><Link href={`/recrutement/offres/${l.o.id}`}><strong>{l.o.intitule}</strong></Link></td>
              <td>{l.o.codeService}</td>
              <td>{l.manager ? `${l.manager.prenom} ${l.manager.nom}` : "—"}</td>
              <td>{l.o.typeContrat}</td>
              <td>{l.nbIntegres} / {l.o.nbPostes}</td>
              <td>{l.nbCandidats}{l.nbActifs > 0 && <small style={{ color: "var(--discret)" }}> ({l.nbActifs} en cours)</small>}</td>
              <td>{l.o.publieeLe ? frDate(l.o.publieeLe) : "—"}</td>
              <td><span className={`badge ${COULEUR[l.o.statut]}`}>{l.o.statut}</span></td>
            </tr>))}</tbody>
        </table></div>
      )}
    </main>
  );
}

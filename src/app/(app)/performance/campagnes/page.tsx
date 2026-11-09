import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { listerCampagnes } from "@/lib/performance-db";
import { LIBELLE_TYPE, type TypeEntretien } from "@/lib/performance";
import { frDate } from "@/lib/gta";
import { OngletsPerformance } from "../onglets";
import { FormulaireCampagne } from "../formulaires";

export const dynamic = "force-dynamic";
const COULEUR: Record<string, string> = { Brouillon: "gris", Ouverte: "vert", Clôturée: "bleu" };

export default async function Campagnes() {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const liste = await listerCampagnes(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  return (
    <main>
      <div className="page-entete"><h1>Entretiens et performance</h1></div>
      <OngletsPerformance actif="campagnes" role={s.role} />
      {liste.length === 0 ? <div className="vide">Aucune campagne. Créez la première ci-dessous.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Campagne</th><th>Type</th><th>Période</th><th>Entretiens</th><th>Signés</th><th>Statut</th></tr></thead>
          <tbody>{liste.map((x) => (
            <tr key={x.c.id}>
              <td><Link href={`/performance/campagnes/${x.c.id}`}><strong>{x.c.intitule}</strong></Link></td>
              <td>{LIBELLE_TYPE[x.c.typeEntretien as TypeEntretien]}</td>
              <td>{frDate(x.c.dateDebut)} → {frDate(x.c.dateFin)}</td>
              <td>{x.total}</td>
              <td>{x.total ? `${x.signes} (${x.tauxSigne} %)` : "—"}</td>
              <td><span className={`badge ${COULEUR[x.c.statut]}`}>{x.c.statut}</span></td>
            </tr>))}</tbody>
        </table></div>
      )}
      <h2>Nouvelle campagne</h2>
      <FormulaireCampagne annee={Number(ref.slice(0, 4))} />
    </main>
  );
}

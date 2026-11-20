import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { historique12Mois, joursEnAttente } from "@/lib/gta-db";
import { frDate, libelleAbsence } from "@/lib/gta";
import { FormulaireAbsence } from "./formulaire";
import { annuler } from "../gta-actions";
import { NavAbsences } from "@/components/nav-absences";

export const BADGE: Record<string, [string, string]> = {
  soumise: ["En attente", "badge orange"], validee: ["Validée", "badge vert"],
  refusee: ["Refusée", "badge rouge"], annulee: ["Annulée", "badge gris"],
};

export default async function MesAbsences() {
  const s = await exigerSession();
  if (s.idCollaborateur === null) return <main><p className="erreur">Votre compte n'est lié à aucun collaborateur.</p></main>;
  const db = await getDb();
  const [c] = await db.select().from(collaborateurs).where(and(eq(collaborateurs.idCollaborateur, s.idCollaborateur)));
  const ref = await getDateReference(db);
  const histo = await historique12Mois(db, s.idCollaborateur, ref.date);
  const [attCp, attRtt] = await Promise.all([joursEnAttente(db, c.idCollaborateur, "CP"), joursEnAttente(db, c.idCollaborateur, "RTT")]);
  const freelance = c.typeContrat === "Freelance";

  return (
    <main>
      <h1>Mes absences</h1>
      <NavAbsences actif="moi" role={s.role} />
      {!freelance && (
        <div className="grille">
          <div className="carte"><h2>{Number(c.soldeCp)} j</h2><p>Congés payés{attCp > 0 ? ` (dont ${attCp} j demandés en attente)` : ""}</p></div>
          <div className="carte"><h2>{Number(c.soldeRtt)} j</h2><p>RTT{attRtt > 0 ? ` (dont ${attRtt} j demandés en attente)` : ""}</p></div>
        </div>
      )}
      <h2>Nouvelle demande</h2>
      <FormulaireAbsence soldeCp={Number(c.soldeCp)} soldeRtt={Number(c.soldeRtt)} enAttenteCp={attCp} enAttenteRtt={attRtt} freelance={freelance} dateRef={ref.date} />
      <h2>Historique des 12 derniers mois</h2>
      {histo.length === 0 ? <p className="sous-titre">Aucune absence sur la période.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Type</th><th>Du</th><th>Au</th><th>Jours</th><th>Statut</th><th>Décision</th><th></th></tr></thead>
            <tbody>
              {histo.map((d) => (
                <tr key={d.id}>
                  <td>{libelleAbsence(d.type, d.sousType)}{d.idJustificatif && <><br /><a href={`/api/documents/${d.idJustificatif}`} target="_blank" rel="noopener noreferrer">Justificatif</a></>}{d.saisiePar !== null && <><br /><span className="badge gris">saisie par les RH</span></>}</td><td>{frDate(d.dateDebut)}</td><td>{frDate(d.dateFin)}</td><td>{Number(d.jours)}</td>
                  <td><span className={BADGE[d.statut][1]}>{BADGE[d.statut][0]}</span></td>
                  <td>{d.motifDecision ?? ""}</td>
                  <td>{d.statut === "soumise" && (
                    <form action={annuler}><input type="hidden" name="id" value={d.id} /><button type="submit" className="lien">Annuler</button></form>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

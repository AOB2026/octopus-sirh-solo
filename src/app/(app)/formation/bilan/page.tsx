import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { anneesBilan, bilanFormation } from "@/lib/formation-db";
import { Anneau, BarresHorizontales } from "@/components/graphiques";
import { OngletsFormation } from "../onglets";

export const dynamic = "force-dynamic";
const n1 = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const euros = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default async function Bilan({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const annees = await anneesBilan(db);
  const courante = Number(ref.slice(0, 4));
  const choix = (await searchParams).annee, annee = Number(choix) || courante;
  const b = (await bilanFormation(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, annee, ref))!;
  const liste = [...new Set([courante, ...annees])].sort((x, y) => y - x);
  return (
    <main>
      <div className="page-entete">
        <h1>Formation</h1>
        <div className="boutons"><a className="btn" href={`/api/formation/bilan?annee=${annee}`}>Exporter le bilan en PDF</a></div>
      </div>
      <OngletsFormation actif="bilan" role={s.role} />
      <form className="filtres" method="get"><select name="annee" defaultValue={annee} aria-label="Année">{liste.map((a) => <option key={a}>{a}</option>)}</select><button type="submit">Afficher</button></form>
      <p className="sous-titre">Bilan {annee} : inscriptions confirmées dont la session débute cette année. Le taux d'accès compte les personnes dont la session est terminée à la date de référence.</p>
      <div className="grille">
        <div className="kpi"><div className="kpi-valeur">{b.formations}</div><div className="kpi-libelle">formations dispensées</div></div>
        <div className="kpi"><div className="kpi-valeur">{b.inscriptions}</div><div className="kpi-libelle">inscriptions confirmées</div></div>
        <div className="kpi"><div className="kpi-valeur">{n1(b.heures)} h</div><div className="kpi-libelle">heures de formation</div></div>
        <div className="kpi alerte"><div className="kpi-valeur">{euros(b.budget)}</div><div className="kpi-libelle">budget engagé</div></div>
        <div className="kpi ok"><div className="kpi-valeur">{n1(b.tauxAcces)} %</div><div className="kpi-libelle">taux d'accès à la formation</div><div className="kpi-detail">{b.ayantSuivi} sur {b.effectif} collaborateurs ont suivi au moins une formation</div></div>
      </div>
      {b.inscriptions === 0 ? <div className="vide" style={{ marginTop: 16 }}>Aucune inscription confirmée en {annee}.</div> : (
        <>
          <div className="deux-graphiques">
            <div><h2>Par domaine</h2><Anneau titre="Inscriptions par domaine" donnees={b.parDomaine.map((d) => ({ cle: d.cle, n: d.n }))} /></div>
            <div><h2>Par type de contrat</h2><Anneau titre="Inscriptions par type de contrat" donnees={b.parContrat.map((d) => ({ cle: d.cle, n: d.n }))} /></div>
          </div>
          <h2>Par service</h2>
          <BarresHorizontales titre="Inscriptions par service" donnees={b.parService.map((d) => ({ cle: d.cle, n: d.n }))} />
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
            <thead><tr><th>Domaine</th><th>Inscriptions</th><th>Heures</th><th>Budget</th></tr></thead>
            <tbody>{b.parDomaine.map((d) => <tr key={d.cle}><td>{d.cle}</td><td>{d.n}</td><td>{n1(d.heures)} h</td><td>{euros(d.budget)}</td></tr>)}</tbody>
          </table></div>
        </>
      )}
    </main>
  );
}

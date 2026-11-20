import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { statsEffectifs } from "@/lib/effectifs-db";
import { frDate } from "@/lib/gta";
import { Anneau, HistogrammeSimple, BarresHorizontales } from "@/components/graphiques";

const n1 = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

export default async function Effectifs() {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = await getDateReference(db);
  const st = (await statsEffectifs(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date))!;
  return (
    <main>
      <h1>Tableau de bord des effectifs</h1>
      <p className="sous-titre">Personnes en poste au {frDate(ref.date)}{ref.simulee ? " (date simulée)" : ""}. Les freelances sont comptés dans l'effectif.</p>
      <p className="boutons"><a href="/api/effectifs/pdf">Exporter en PDF</a> <a href="/api/effectifs/pptx">Exporter en PowerPoint</a> <a href="/api/effectifs/xlsx">Exporter en Excel (liste complète)</a></p>
      <div className="grille">
        <section className="carte"><h2>Effectif</h2><p className="chiffre">{st.total}</p></section>
        <section className="carte"><h2>Taux de contrats précaires</h2><p className="chiffre">{n1(st.tauxPrecaires)} %</p><p>{st.precaires} CDD, stages et alternances sur {st.total}</p></section>
        <section className="carte"><h2>Âge moyen</h2><p className="chiffre">{n1(st.ageMoyen)} ans</p></section>
      </div>
      <div className="deux-graphiques">
        <div><h2>Par type de contrat</h2><Anneau titre="Répartition des effectifs par type de contrat" donnees={st.parContrat} /></div>
        <div><h2>Pyramide des âges</h2><HistogrammeSimple titre="Pyramide des âges par tranche de 5 ans" donnees={st.pyramide} /></div>
      </div>
      <h2>Par service</h2>
      <BarresHorizontales titre="Effectif par service" donnees={st.parService} />
      <div className="deux-graphiques">
        <div><h2>Ancienneté moyenne par service</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table><thead><tr><th>Service</th><th>Effectif</th><th>Ancienneté moyenne</th></tr></thead>
            <tbody>{st.ancienneteParService.map((x) => <tr key={x.cle}><td>{x.cle}</td><td>{x.n}</td><td>{n1(x.moyenneAnnees)} ans</td></tr>)}</tbody></table></div></div>
        <div><h2>Ancienneté moyenne par classification</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table><thead><tr><th>Classification</th><th>Effectif</th><th>Ancienneté moyenne</th></tr></thead>
            <tbody>{st.ancienneteParClassification.map((x) => <tr key={x.cle}><td>{x.cle}</td><td>{x.n}</td><td>{n1(x.moyenneAnnees)} ans</td></tr>)}</tbody></table></div></div>
      </div>
    </main>
  );
}

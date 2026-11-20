import { exigerRole } from "@/lib/session";
import { collaborateurs } from "@/db/schema";
import { ETABLISSEMENTS, SOCIETES } from "@/lib/organisation";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { tableauDirection } from "@/lib/pilotage-db";
import { frDate } from "@/lib/gta";
import { CourbeNet, HistogrammeSimple, Anneau } from "@/components/graphiques";

export const dynamic = "force-dynamic";
const n1 = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const eur = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 0 }) + " €";

export default async function Pilotage({ searchParams }: { searchParams: Promise<{ service?: string; societe?: string; etab?: string; manager?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = await getDateReference(db);
  const f = await searchParams;
  const filtre = { service: f.service || undefined, societe: f.societe || undefined, etablissement: f.etab || undefined, manager: Number(f.manager) || undefined };
  const tous = await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, idManager: collaborateurs.idManager, codeService: collaborateurs.codeService }).from(collaborateurs);
  const services = [...new Set(tous.map((c) => c.codeService))].sort();
  const idsManagers = new Set(tous.map((c) => c.idManager).filter((x): x is number => x !== null));
  const managers = tous.filter((c) => idsManagers.has(c.id)).sort((a, b) => a.nom.localeCompare(b.nom));
  const filtreActif = Object.values(filtre).some(Boolean);
  const p = (await tableauDirection(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date, filtre))!;
  const alertes: string[] = [];
  if (p.contratsEchus) alertes.push(`${p.contratsEchus} contrat${p.contratsEchus > 1 ? "s" : ""} à échéance dépassée (considéré${p.contratsEchus > 1 ? "s" : ""} comme sorti${p.contratsEchus > 1 ? "s" : ""} dans ces indicateurs).`);
  if (p.finsContrat60j) alertes.push(`${p.finsContrat60j} fin${p.finsContrat60j > 1 ? "s" : ""} de contrat dans les 60 prochains jours.`);
  if (p.absenteisme > 5) alertes.push(`Absentéisme de ${n1(p.absenteisme)} % sur 12 mois, au-dessus de 5 %.`);
  if (p.turnover > 20) alertes.push(`Turnover de ${n1(p.turnover)} % sur 12 mois, au-dessus de 20 %.`);
  return (
    <main>
      <h1>Tableau de bord direction</h1>
      <p className="sous-titre">Indicateurs RH sur 12 mois glissants au {frDate(ref.date)}{ref.simulee ? " (date simulée)" : ""}. Une sortie est une sortie déclarée ou la fin d'un contrat à échéance. La masse salariale est estimée à partir des salaires bruts contractuels.</p>
      <form className="filtres" method="get" aria-label="Filtres du tableau de bord">
        <select name="service" defaultValue={f.service ?? ""} aria-label="Service"><option value="">Tous les services</option>{services.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <select name="societe" defaultValue={f.societe ?? ""} aria-label="Société"><option value="">Toutes les sociétés</option>{SOCIETES.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <select name="etab" defaultValue={f.etab ?? ""} aria-label="Établissement"><option value="">Tous les établissements</option>{ETABLISSEMENTS.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <select name="manager" defaultValue={f.manager ?? ""} aria-label="Manager"><option value="">Tous les managers</option>{managers.map((m) => <option key={m.id} value={m.id}>{m.prenom} {m.nom}</option>)}</select>
        <button type="submit">Filtrer</button>{filtreActif && <a className="btn secondaire petit" href="/pilotage">Réinitialiser</a>}
      </form>
      {filtreActif && <p className="info" role="status">Vue filtrée : {p.effectif} personne(s) active(s). Les exports portent sur toute l&apos;entreprise.</p>}
      <p className="boutons"><a href="/api/export/pilotage?format=xlsx">Exporter en Excel</a> <a href="/api/export/pilotage?format=pdf">Exporter en PDF</a> <a href="/api/pilotage/csv">Exporter en CSV</a> <a href={`/api/pilotage/pptx?${new URLSearchParams(Object.entries({ service: f.service, societe: f.societe, etab: f.etab, manager: f.manager }).filter(([, v]) => v) as [string, string][])}`}>Exporter en PowerPoint</a></p>
      <div className="grille">
        <section className="carte kpi"><h2>Effectif actif</h2><p className="chiffre">{p.effectif}</p><p>{p.variationEffectif === null ? "" : `${p.variationEffectif > 0 ? "+" : ""}${n1(p.variationEffectif)} % sur un an`}</p></section>
        <section className="carte kpi"><h2>Turnover</h2><p className="chiffre">{n1(p.turnover)} %</p><p>{p.entrees12} entrées, {p.sorties12} sorties</p></section>
        <section className="carte kpi"><h2>Absentéisme</h2><p className="chiffre">{n1(p.absenteisme)} %</p><p>{n1(p.joursAbsence)} jours ouvrés (maladie, sans solde, autres)</p></section>
        <section className="carte kpi"><h2>Masse salariale brute</h2><p className="chiffre">{eur(p.masseBrute)}</p><p>par mois, coût employeur {eur(p.coutEmployeur)}</p></section>
      </div>
      <div className="grille">
        <section className="carte kpi"><h2>Salaire moyen</h2><p className="chiffre">{eur(p.salaireMoyen)}</p></section>
        <section className="carte kpi"><h2>Âge moyen</h2><p className="chiffre">{n1(p.ageMoyen)} ans</p></section>
        <section className="carte kpi"><h2>Ancienneté moyenne</h2><p className="chiffre">{n1(p.ancienneteMoyenne)} ans</p></section>
      </div>
      {alertes.length > 0 && <section className="carte"><h2>Points d'attention</h2><ul className="liste-simple">{alertes.map((a) => <li key={a}>{a}</li>)}</ul></section>}
      <div className="deux-graphiques">
        <div><h2>Effectif par mois</h2><HistogrammeSimple titre="Effectif en fin de mois sur 12 mois" donnees={p.serie.map((x) => ({ cle: x.libelle, n: x.effectif }))} /></div>
        <div><h2>Masse salariale brute par mois</h2><CourbeNet titre="Masse salariale brute mensuelle estimée" points={p.serie.map((x) => ({ libelle: x.libelle, net: x.masse }))} /></div>
      </div>
      <div className="deux-graphiques">
        <div><h2>Entrées par mois</h2><HistogrammeSimple titre="Entrées par mois" donnees={p.serie.map((x) => ({ cle: x.libelle, n: x.entrees }))} /></div>
        <div><h2>Sorties par mois</h2><HistogrammeSimple titre="Sorties par mois" donnees={p.serie.map((x) => ({ cle: x.libelle, n: x.sorties }))} /></div>
      </div>
      <div className="deux-graphiques">
        <div><h2>Absentéisme par mois (%)</h2><CourbeNet titre="Taux d'absentéisme mensuel en pourcentage" points={p.serie.map((x) => ({ libelle: x.libelle, net: x.absenteisme }))} /></div>
        <div><h2>Types de contrat</h2><Anneau titre="Répartition des effectifs actifs par type de contrat" donnees={p.parContrat.map((g) => ({ cle: g.cle, n: g.n }))} /></div>
      </div>
      <h2>Par service</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table><thead><tr><th>Service</th><th>Effectif</th><th>Masse brute / mois</th><th>Âge moyen</th><th>Ancienneté</th><th>Absentéisme</th><th>Départs 12 mois</th></tr></thead>
        <tbody>{p.parService.map((g) => <tr key={g.cle}><td>{g.cle}</td><td>{g.n}</td><td>{eur(g.masse)}</td><td>{n1(g.age)} ans</td><td>{n1(g.anciennete)} ans</td><td>{n1(g.absenteisme)} %</td><td>{g.departs}</td></tr>)}</tbody></table></div>
    </main>
  );
}

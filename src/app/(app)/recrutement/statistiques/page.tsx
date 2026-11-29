import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { statistiquesRecrutement, type Acteur } from "@/lib/recrutement-db";
import { SOURCES } from "@/lib/recrutement";
import { frDate } from "@/lib/gta";
import { BarresHorizontales, HistogrammeSimple } from "@/components/graphiques";
import { OngletsRecrutement } from "../onglets";

export const dynamic = "force-dynamic";

type F = { periode?: string; du?: string; au?: string; service?: string; contrat?: string; source?: string; offre?: string; tri?: string; ordre?: string };
const COLONNES = [["intitule", "Offre"], ["service", "Service"], ["contrat", "Contrat"], ["statut", "Statut"], ["candidatures", "Candidatures"], ["enCours", "En cours"], ["integres", "Intégrés"], ["taux", "Conversion"], ["delai", "Délai moyen"]] as const;
type Col = (typeof COLONNES)[number][0];
const COULEUR: Record<string, string> = { Brouillon: "gris", Publiée: "vert", Pourvue: "bleu", Annulée: "rouge" };
const dateValide = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);

/** Période prédéfinie → bornes (à partir de la date de référence). */
function bornes(periode: string | undefined, ref: string): { du?: string; au?: string } {
  const d = new Date(`${ref}T12:00:00Z`), iso = (x: Date) => x.toISOString().slice(0, 10);
  const moins = (jours: number) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - jours); return iso(x); };
  if (periode === "30j") return { du: moins(30), au: ref };
  if (periode === "90j") return { du: moins(90), au: ref };
  if (periode === "12m") return { du: moins(365), au: ref };
  if (periode === "annee") return { du: `${ref.slice(0, 4)}-01-01`, au: ref };
  return {};
}

/** Statistiques de recrutement (lot 80) : filtres (période, service, contrat, source, offre), indicateurs, graphiques et détail par offre triable. */
export default async function Stats({ searchParams }: { searchParams: Promise<F> }) {
  const s = await exigerSession();
  if (s.role === "COLLABORATEUR") redirect("/accueil?acces=refuse");
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const f = await searchParams;
  const perso = f.periode === "perso";
  const { du, au } = perso ? { du: dateValide(f.du), au: dateValide(f.au) } : bornes(f.periode, ref);
  const st = await statistiquesRecrutement(db, a, ref, { du, au, service: f.service || undefined, contrat: f.contrat || undefined, source: f.source || undefined, offre: Number(f.offre) || undefined });
  const tri: Col = (COLONNES.some(([k]) => k === f.tri) ? f.tri : "candidatures") as Col;
  const asc = f.ordre === "asc";
  const lignes = [...st.detailOffres].sort((x, y) => {
    const vx = x[tri], vy = y[tri];
    const c = typeof vx === "number" || typeof vy === "number" ? (Number(vx ?? -1) - Number(vy ?? -1)) : String(vx ?? "").localeCompare(String(vy ?? ""), "fr");
    return asc ? c : -c;
  });
  const params = (o: Partial<F>) => `?${new URLSearchParams(Object.entries({ ...f, ...o }).filter((e): e is [string, string] => !!e[1])).toString()}`;
  const filtresActifs = [f.periode && f.periode !== "tout", f.service, f.contrat, f.source, f.offre].filter(Boolean).length;
  const libPeriode = du || au ? `du ${du ? frDate(du) : "début"} au ${au ? frDate(au) : "aujourd'hui"}` : "toute la période";
  return (
    <main className="page-large">
      <div className="page-entete"><h1>Recrutement</h1></div>
      <OngletsRecrutement actif="stats" />

      <form className="carte filtres-stats" method="get" aria-label="Filtres des statistiques">
        <label>Période<select name="periode" defaultValue={f.periode ?? "tout"}>
          <option value="tout">Toute la période</option><option value="30j">30 derniers jours</option><option value="90j">3 derniers mois</option><option value="12m">12 derniers mois</option><option value="annee">Année en cours</option><option value="perso">Personnalisée…</option>
        </select></label>
        <label>Du<input type="date" name="du" defaultValue={perso ? f.du : du} /></label>
        <label>Au<input type="date" name="au" defaultValue={perso ? f.au : au} /></label>
        <label>Service<select name="service" defaultValue={f.service ?? ""}><option value="">Tous</option>{st.choix.services.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Contrat<select name="contrat" defaultValue={f.contrat ?? ""}><option value="">Tous</option>{st.choix.contrats.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Source<select name="source" defaultValue={f.source ?? ""}><option value="">Toutes</option>{SOURCES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Offre<select name="offre" defaultValue={f.offre ?? ""}><option value="">Toutes</option>{st.choix.offres.map((o) => <option key={o.id} value={o.id}>{o.intitule}</option>)}</select></label>
        <input type="hidden" name="tri" value={tri} /><input type="hidden" name="ordre" value={asc ? "asc" : "desc"} />
        <div className="boutons"><button type="submit">Appliquer</button>{filtresActifs > 0 && <Link className="btn secondaire" href="/recrutement/statistiques">Réinitialiser</Link>}</div>
        <p className="sous-titre filtres-resume">Candidatures reçues {libPeriode}{filtresActifs > 0 ? ` · ${filtresActifs} filtre(s) actif(s)` : ""}. Pour une période personnalisée, choisissez « Personnalisée… » puis les dates.</p>
      </form>

      <div className="kpis-stats">
        <div className="kpi"><span>Offres publiées</span><strong>{st.offresPubliees}</strong><small>{st.offresPourvues} pourvue(s)</small></div>
        <div className="kpi"><span>Candidatures</span><strong>{st.candidats}</strong><small>{st.enCours} en cours · {st.refuses} refusée(s)</small></div>
        <div className="kpi ok"><span>Intégrations</span><strong>{st.integres}</strong><small>taux de conversion {String(st.tauxConversion).replace(".", ",")} %</small></div>
        <div className="kpi alerte"><span>Délai moyen</span><strong>{st.delaiMoyen === null ? "—" : `${st.delaiMoyen} j`}</strong><small>de la publication à l&apos;arrivée</small></div>
      </div>

      <div className="stats-graphes">
        <section className="carte"><h2>Entonnoir de recrutement</h2><BarresHorizontales titre="Candidats ayant atteint chaque étape" donnees={st.entonnoir} /></section>
        <section className="carte"><h2>Sources des candidatures</h2>
          {st.sources.length === 0 ? <p className="vide">Aucune candidature sur ces critères.</p> : <BarresHorizontales titre="Candidatures par source" donnees={st.sources.map((x) => ({ cle: x.cle, n: x.n }))} />}
          {st.sources.some((x) => x.integres > 0) && <p className="estimation">Intégrés par source : {st.sources.filter((x) => x.integres > 0).map((x) => `${x.cle} (${x.integres})`).join(", ")}.</p>}</section>
        <section className="carte large"><h2>Recrutements par mois d&apos;arrivée</h2>
          {st.parMois.length === 0 ? <p className="vide">Aucune intégration sur ces critères.</p> : <HistogrammeSimple titre="Recrutements par mois" donnees={st.parMois} />}</section>
      </div>

      <section aria-labelledby="t-detail">
        <h2 id="t-detail">Détail par offre ({lignes.length})</h2>
        <p className="sous-titre">Cliquez sur un en-tête de colonne pour trier (un second clic inverse l&apos;ordre).</p>
        {lignes.length === 0 ? <p className="vide">Aucune offre sur ces critères.</p> : (
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Détail par offre"><table className="tableau-trie">
            <thead><tr>{COLONNES.map(([k, l]) => {
              const actif = tri === k;
              return <th key={k} aria-sort={actif ? (asc ? "ascending" : "descending") : "none"}><Link href={params({ tri: k, ordre: actif && !asc ? "asc" : "desc" })}>{l}{actif ? (asc ? " ▲" : " ▼") : ""}</Link></th>;
            })}</tr></thead>
            <tbody>{lignes.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/recrutement/offres/${o.id}`}>{o.intitule}</Link>{o.publieeLe && <><br /><small>publiée le {frDate(o.publieeLe)}</small></>}</td>
                <td>{o.service}</td><td>{o.contrat}</td><td><span className={`badge ${COULEUR[o.statut] ?? ""}`}>{o.statut}</span></td>
                <td className="nombre">{o.candidatures}</td><td className="nombre">{o.enCours}</td><td className="nombre">{o.integres}</td>
                <td className="nombre">{String(o.taux).replace(".", ",")} %</td><td className="nombre">{o.delai === null ? "—" : `${o.delai} j`}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>
    </main>
  );
}

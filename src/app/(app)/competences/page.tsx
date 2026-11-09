import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { gpec, personnesAvecCompetences } from "@/lib/competences-db";
import { detenteurs, SEUIL_RETRAITE } from "@/lib/competences";
import { ageEnAnnees } from "@/lib/gta";
import { BarresHorizontales } from "@/components/graphiques";

export const dynamic = "force-dynamic";

export default async function Competences({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await exigerRole("RH_ADMIN", "MANAGER");
  const { q = "" } = await searchParams;
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const g = await gpec(db, s, ref);
  const trouves = q.trim() ? detenteurs(await personnesAvecCompetences(db, s), q) : [];
  const top = g.competences.slice(0, 15);
  const max = Math.max(1, ...top.flatMap((c) => Object.values(c.parService)));
  return (
    <main>
      <h1>Compétences et GPEC</h1>
      <p className="sous-titre">{g.rh ? "Cartographie des compétences de toute l'entreprise" : "Cartographie des compétences de votre équipe"} : qui sait faire quoi, compétences rares et besoins à anticiper.</p>
      <div className="grille">
        <section className="carte kpi"><h2>Compétences recensées</h2><p className="chiffre">{g.competences.length}</p><p>{g.personnes} personnes</p></section>
        <section className="carte kpi"><h2>Compétences critiques</h2><p className="chiffre">{g.critiques.length}</p><p>détenues par une seule personne</p></section>
        {g.rh && <section className="carte kpi"><h2>Proches de la retraite</h2><p className="chiffre">{g.retraite.length}</p><p>{SEUIL_RETRAITE} ans et plus</p></section>}
        <section className="carte kpi"><h2>Services</h2><p className="chiffre">{g.services.length}</p></section>
      </div>
      <form className="filtres" method="get" role="search">
        <input name="q" defaultValue={q} placeholder="Qui maîtrise… ? (ex. Excel, Paie, React)" aria-label="Rechercher une compétence" />
        <button type="submit">Rechercher</button>
      </form>
      {q.trim() && (trouves.length === 0 ? <p className="vide">Personne ne déclare cette compétence.</p> : (
        <section aria-label="Résultats de la recherche"><h2>{trouves.length} personne{trouves.length > 1 ? "s" : ""} pour « {q} »</h2>
          <ul className="liste-simple">{trouves.map((p) => <li key={p.id}><Link href={`/collaborateurs/${p.id}`}><strong>{p.prenom} {p.nom}</strong></Link><span>{p.poste} · {p.service}</span><span className="meta">{p.competences.join(", ")}</span></li>)}</ul></section>
      ))}
      <h2>Compétences les plus répandues</h2>
      <BarresHorizontales titre="Nombre de personnes par compétence" donnees={g.competences.slice(0, 12).map((c) => ({ cle: c.nom, n: c.n }))} />
      <h2>Carte des compétences par service</h2>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Carte des compétences par service (défilement horizontal possible)">
        <table className="carte-chaleur">
          <thead><tr><th>Compétence</th>{g.services.map((sv) => <th key={sv}>{sv}</th>)}<th>Total</th></tr></thead>
          <tbody>{top.map((c) => (
            <tr key={c.nom}><th scope="row">{c.nom}</th>
              {g.services.map((sv) => { const n = c.parService[sv] ?? 0; return <td key={sv} style={n ? { background: `rgba(31, 78, 140, ${(0.1 + 0.28 * (n / max)).toFixed(2)})`, color: "#111" } : undefined}>{n || ""}</td>; })}
              <td><strong>{c.n}</strong></td></tr>))}</tbody>
        </table>
      </div>
      <div className="deux-graphiques">
        <section aria-label="Compétences critiques"><h2>Compétences critiques ({g.critiques.length})</h2>
          <p className="sous-titre">Détenues par une seule personne : un départ ou une absence longue les ferait disparaître.</p>
          {g.critiques.length === 0 ? <p className="vide">Aucune.</p> : <ul className="liste-simple">{g.critiques.slice(0, 15).map((c) => <li key={c.nom}><span className="badge orange">{c.nom}</span><span>{Object.keys(c.parService).join(", ")}</span></li>)}</ul>}
        </section>
        {g.rh && <section aria-label="Départs en retraite à anticiper"><h2>Retraite à anticiper ({g.retraite.length})</h2>
          <p className="sous-titre">Personnes de {SEUIL_RETRAITE} ans et plus (âge légal de départ : 64 ans).</p>
          {g.retraite.length === 0 ? <p className="vide">Aucune.</p> : <ul className="liste-simple">{g.retraite.slice(0, 12).map((p) => <li key={p.id}><Link href={`/collaborateurs/${p.id}`}>{p.prenom} {p.nom}</Link><span>{ageEnAnnees(p.dateNaissance, ref)} ans · {p.service}</span></li>)}</ul>}
          {g.fragiles.length > 0 && <p className="sous-titre">Compétences uniquement détenues par des personnes proches de la retraite : {g.fragiles.map((c) => c.nom).join(", ")}.</p>}
        </section>}
      </div>
      <h2>Offres ouvertes et mobilité interne</h2>
      {g.offres.length === 0 ? <p className="vide">Aucune offre publiée.</p> : (
        <ul className="liste-simple">{g.offres.map((o) => (
          <li key={o.id}>
            <div><strong>{o.intitule}</strong> <small>({o.service})</small>
              <p>Compétences recherchées : {o.requises.length ? o.requises.join(", ") : "non précisées"}</p>
              {g.rh && (o.internes.length === 0 ? <p><small>Aucun profil interne ne couvre au moins la moitié de ces compétences.</small></p> :
                <p>Profils internes possibles : {o.internes.map((m) => <span key={m.personne.id}><Link href={`/collaborateurs/${m.personne.id}`}>{m.personne.prenom} {m.personne.nom}</Link> <small>({Math.round(m.score * 100)} %)</small>{" "}</span>)}</p>)}
            </div>
          </li>))}</ul>
      )}
    </main>
  );
}

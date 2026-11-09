import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { auteursJournal, rechercherJournal, syntheseJournal } from "@/lib/journal-db";
import { CATEGORIES_JOURNAL, actionsConnues, libelleAction } from "@/lib/journal";

export const dynamic = "force-dynamic";
type P = { categorie?: string; action?: string; utilisateur?: string; du?: string; au?: string; q?: string; page?: string };

export default async function Journal({ searchParams }: { searchParams: Promise<P> }) {
  const s = await exigerRole("RH_ADMIN");
  const p = await searchParams;
  const db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const f = { categorie: p.categorie || undefined, action: p.action || undefined, utilisateur: Number(p.utilisateur) || undefined, du: p.du || undefined, au: p.au || undefined, q: p.q || undefined, page: Math.max(1, Number(p.page) || 1) };
  const [r, syn, auteurs] = await Promise.all([rechercherJournal(db, a, f), syntheseJournal(db, a), auteursJournal(db, a)]);
  const j = r!, sy = syn!;
  const filtres = { ...(f.categorie && { categorie: f.categorie }), ...(f.action && { action: f.action }), ...(f.utilisateur && { utilisateur: String(f.utilisateur) }), ...(f.du && { du: f.du }), ...(f.au && { au: f.au }), ...(f.q && { q: f.q }) };
  const lien = (n: number) => `/journal?${new URLSearchParams({ ...filtres, page: String(n) })}`;
  return (
    <main>
      <h1>Journal d'activité</h1>
      <p className="sous-titre">Trace des actions sensibles réalisées dans Octopus : connexions, décisions, documents, exports, paie… Réservé aux RH.</p>
      <div className="grille">
        <section className="carte kpi"><h2>Événements (24 h)</h2><p className="chiffre">{sy.evenements24h}</p><p>{sy.evenements7j} sur 7 jours</p></section>
        <section className="carte kpi"><h2>Connexions (7 j)</h2><p className="chiffre">{sy.connexions7j}</p><p>{sy.echecsConnexion24h} échec{sy.echecsConnexion24h > 1 ? "s" : ""} sur 24 h</p></section>
        <section className="carte kpi"><h2>Téléchargements (7 j)</h2><p className="chiffre">{sy.telechargements7j}</p><p>documents du personnel</p></section>
        <section className="carte kpi"><h2>Exports (7 j)</h2><p className="chiffre">{sy.exports7j}</p><p>fichiers de données</p></section>
      </div>
      <form className="filtres" method="get">
        <input name="q" defaultValue={p.q} placeholder="Rechercher (action, objet, personne)" aria-label="Recherche" />
        <select name="categorie" defaultValue={p.categorie ?? ""} aria-label="Catégorie"><option value="">Toutes les catégories</option>{CATEGORIES_JOURNAL.map((c) => <option key={c}>{c}</option>)}</select>
        <select name="action" defaultValue={p.action ?? ""} aria-label="Action"><option value="">Toutes les actions</option>{actionsConnues.map((x) => <option key={x} value={x}>{libelleAction(x)}</option>)}</select>
        <select name="utilisateur" defaultValue={p.utilisateur ?? ""} aria-label="Auteur"><option value="">Tous les auteurs</option>{auteurs.map((u) => <option key={u.id} value={u.id}>{u.prenom ? `${u.prenom} ${u.nom}` : u.email}</option>)}</select>
        <label>Du <input type="date" name="du" defaultValue={p.du} /></label>
        <label>au <input type="date" name="au" defaultValue={p.au} /></label>
        <button type="submit">Filtrer</button>
        <a className="btn secondaire petit" href={`/api/journal/csv?${new URLSearchParams(filtres)}`}>Exporter en CSV</a>
      </form>
      <p className="sous-titre">{j.total} événement{j.total > 1 ? "s" : ""}</p>
      {j.lignes.length === 0 ? <p className="vide">Aucun événement ne correspond.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Date</th><th>Auteur</th><th>Action</th><th>Objet</th><th>Détail</th></tr></thead>
          <tbody>{j.lignes.map((x) => (
            <tr key={x.id}>
              <td>{x.quand}</td>
              <td>{x.auteur}{x.role && <><br /><small style={{ color: "var(--discret)" }}>{x.role === "RH_ADMIN" ? "RH" : x.role === "MANAGER" ? "Manager" : "Collaborateur"}</small></>}{x.substitution && <><br /><span className="badge gris">saisie par substitution</span></>}</td>
              <td><span className={`badge ${x.action === "connexion_echec" ? "rouge" : "gris"}`}>{x.libelle}</span><br /><small style={{ color: "var(--discret)" }}>{x.categorie}</small></td>
              <td>{x.objet}</td>
              <td><small>{x.detail}</small></td>
            </tr>))}</tbody>
        </table></div>
      )}
      {j.pages > 1 && <p className="pagination">{j.page > 1 && <Link href={lien(j.page - 1)}>← Plus récents</Link>} Page {j.page} sur {j.pages} {j.page < j.pages && <Link href={lien(j.page + 1)}>Plus anciens →</Link>}</p>}
    </main>
  );
}

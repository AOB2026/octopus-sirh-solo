import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { listerComptes, journalDeSecurite, collaborateursSansCompte } from "@/lib/compte-db";
import { CreerCompte } from "./creer-compte";
import { ActionsCompte } from "./actions-compte";

export const dynamic = "force-dynamic";

const LIBELLE_ACTION: Record<string, string> = {
  connexion: "Connexion", connexion_echec: "Échec de connexion", mdp_change: "Mot de passe changé", mdp_reinitialise: "Mot de passe réinitialisé",
  compte_debloque: "Compte débloqué", compte_cree: "Compte créé", compte_desactive: "Compte désactivé", compte_reactive: "Compte réactivé", role_modifie: "Rôle modifié",
};
const LIBELLE_ROLE = { RH_ADMIN: "Administrateur RH", MANAGER: "Manager", COLLABORATEUR: "Collaborateur" } as Record<string, string>;

export default async function Comptes({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; etat?: string; page?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const { q = "", role = "", etat = "", page = "1" } = await searchParams;
  const db = await getDb();
  const tous = await listerComptes(db, { q, role, etat });
  const PAR_PAGE = 20, pages = Math.max(1, Math.ceil(tous.length / PAR_PAGE)), p = Math.min(pages, Math.max(1, Number(page) || 1));
  const lignes = tous.slice((p - 1) * PAR_PAGE, p * PAR_PAGE);
  const journal = await journalDeSecurite(db, 15);
  const lien = (n: number) => `/comptes?${new URLSearchParams({ ...(q && { q }), ...(role && { role }), ...(etat && { etat }), page: String(n) })}`;
  const nbVerrous = tous.filter((c) => c.verrouille).length;
  const sansCompte = await collaborateursSansCompte(db);
  return (
    <main>
      <div className="page-entete"><h1>Comptes utilisateurs</h1></div>
      <p className="sous-titre">Réinitialisez un mot de passe oublié, débloquez un compte, désactivez le compte d'une personne qui part. Chaque action est tracée.</p>
      <div className="grille" style={{ marginBottom: 14 }}>
        <div className="kpi"><div className="kpi-valeur">{tous.length}</div><div className="kpi-libelle">comptes{q || role || etat ? " (filtrés)" : ""}</div></div>
        <div className="kpi alerte"><div className="kpi-valeur">{tous.filter((c) => c.mdpAChanger).length}</div><div className="kpi-libelle">mot de passe initial à changer</div></div>
        <div className="kpi erreur"><div className="kpi-valeur">{nbVerrous}</div><div className="kpi-libelle">compte{nbVerrous > 1 ? "s" : ""} verrouillé{nbVerrous > 1 ? "s" : ""}</div></div>
        <div className="kpi"><div className="kpi-valeur">{tous.filter((c) => !c.actif).length}</div><div className="kpi-libelle">désactivé{tous.filter((c) => !c.actif).length > 1 ? "s" : ""}</div></div>
      </div>
      {sansCompte.length > 0 && (
        <section className="carte alerte-douce" aria-labelledby="t-sans-compte">
          <h2 id="t-sans-compte">{`Nouveaux salariés sans compte (${sansCompte.length})`}</h2>
          <p className="discret">Profils créés depuis un contrat signé (module Entrée) ou ajoutés sans compte. Créez leur compte : un mot de passe provisoire s&apos;affiche une seule fois, à changer à la première connexion.</p>
          <ul className="liste-sans-compte">{sansCompte.map((c) => <li key={c.id}><span><strong>{c.prenom} {c.nom}</strong><br /><small>{c.email} · {c.service}</small></span><CreerCompte id={c.id} nom={`${c.prenom} ${c.nom}`} /></li>)}</ul>
        </section>
      )}
      <form className="filtres" method="get">
        <input name="q" defaultValue={q} placeholder="Nom, prénom ou e-mail" aria-label="Recherche" />
        <select name="role" defaultValue={role} aria-label="Rôle"><option value="">Tous les rôles</option>{Object.entries(LIBELLE_ROLE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select name="etat" defaultValue={etat} aria-label="État"><option value="">Tous les états</option><option value="actif">Actifs</option><option value="inactif">Désactivés</option><option value="a_changer">Mot de passe à changer</option></select>
        <button type="submit">Filtrer</button>
      </form>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
        <table>
          <thead><tr><th>Personne</th><th>Rôle</th><th>État</th><th>Actions</th></tr></thead>
          <tbody>
            {lignes.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.prenom} {c.nom}</strong><br /><small style={{ color: "var(--discret)" }}>{c.email}{c.service ? ` · ${c.service}` : ""}</small></td>
                <td>{LIBELLE_ROLE[c.role] ?? c.role}</td>
                <td>
                  <span className={`badge ${c.actif ? "vert" : "gris"}`}>{c.actif ? "Actif" : "Désactivé"}</span>{" "}
                  {c.verrouille && <span className="badge rouge">Verrouillé</span>}{" "}
                  {c.mdpAChanger && <span className="badge orange">Mot de passe initial</span>}
                </td>
                <td><ActionsCompte id={c.id} actif={c.actif} verrouille={c.verrouille} role={c.role} estMoi={c.id === s.idUtilisateur} email={c.email} /></td>
              </tr>
            ))}
            {lignes.length === 0 && <tr><td colSpan={4}>Aucun compte ne correspond.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="pagination" aria-label="Pagination">
          {p > 1 && <a href={lien(p - 1)}>← Précédent</a>}<span>Page {p} / {pages}</span>{p < pages && <a href={lien(p + 1)}>Suivant →</a>}
        </nav>
      )}
      <h2>Journal de sécurité</h2>
      <ul className="liste-simple">
        {journal.map((j) => (
          <li key={j.id}><strong>{LIBELLE_ACTION[j.action] ?? j.action}</strong>{j.action === "connexion_echec" && j.objet ? <span>{j.objet}</span> : null}
            <span className="meta">{new Date(j.creeLe).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</span></li>
        ))}
      </ul>
    </main>
  );
}

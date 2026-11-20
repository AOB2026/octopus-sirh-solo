import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { TRIS_DEMANDES, listerDemandes, tableauDeBord } from "@/lib/gta-db";
import { TYPES_ABSENCE, commentaireAffiche, frDate, libelleAbsence } from "@/lib/gta";
import Link from "next/link";
import { Decision } from "./decision";
import { NavAbsences } from "@/components/nav-absences";

const STATUTS: Record<string, string> = { soumise: "En attente", validee: "Validée", refusee: "Refusée", annulee: "Annulée" };
const envoi = (d: Date) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
type SP = Promise<Record<string, string | undefined>>;

export default async function Equipe({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const s = await exigerRole("MANAGER", "RH_ADMIN");
  const db = await getDb();
  const ref = await getDateReference(db);
  const rh = s.role === "RH_ADMIN";
  // Manager : son équipe directe. Administrateur RH : toute l'entreprise (sauf lui-même pour les décisions).
  const portee = rh ? undefined : eq(collaborateurs.idManager, s.idCollaborateur ?? -1);
  const t = await tableauDeBord(db, portee, ref.date, rh ? s.idCollaborateur : null);
  // La nature médicale d'une absence n'est pas communiquée aux managers.
  const type = (x: string) => (!rh && x === "Maladie" ? "Absence" : x);
  const nomComplet = (p: { prenom: string; nom: string }) => `${p.prenom} ${p.nom}`;
  const justif = (d: { idJustificatif: number | null; type: string }) => d.idJustificatif === null ? <span className="discret">—</span>
    : rh ? <a href={`/api/documents/${d.idJustificatif}`} target="_blank" rel="noopener noreferrer">Ouvrir</a> : <span className="badge vert">Fourni</span>;
  const liste = await listerDemandes(db, portee, { q: sp.q, service: sp.service, statut: sp.statut, type: sp.type, envoiDu: sp.envoiDu, envoiAu: sp.envoiAu, du: sp.du, au: sp.au, tri: sp.tri, sens: sp.sens, page: Number(sp.page) || 1 });
  const lienPage = (n: number) => `/equipe?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v) as [string, string][]), page: String(n) }).toString()}#t-toutes`;
  const moyenne = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} j`);

  return (
    <main>
      <h1>{rh ? "Suivi des absences" : "Mon équipe"}</h1>
      <NavAbsences actif="equipe" role={s.role} />
      <p className="sous-titre">
        {t.equipe.length} personne{t.equipe.length > 1 ? "s" : ""} · semaine du {frDate(t.semaine.debut)} au {frDate(t.semaine.fin)} · date de référence : {frDate(ref.date)}
      </p>
      {rh && <p className="boutons"><a href="/substitution">Saisir une absence pour un collaborateur</a></p>}
      <p className="boutons"><a href="/api/export/absences?format=xlsx">Exporter en Excel</a> <a href="/api/export/absences?format=pdf">Exporter en PDF</a></p>
      <div className="grille">
        <div className="carte"><h2>{t.enAttente.length}</h2><p>demande{t.enAttente.length > 1 ? "s" : ""} en attente</p></div>
        <div className="carte"><h2>{t.absentsSemaine.length}</h2><p>absence{t.absentsSemaine.length > 1 ? "s" : ""} cette semaine</p></div>
        <div className="carte"><h2>{moyenne(t.soldeMoyenCp)}</h2><p>solde moyen de congés payés</p></div>
        <div className="carte"><h2>{moyenne(t.soldeMoyenRtt)}</h2><p>solde moyen de RTT</p></div>
      </div>

      <h2>Demandes à traiter</h2>
      {t.enAttente.length === 0 ? <p className="sous-titre">Aucune demande en attente.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Collaborateur</th><th>Type</th><th>Période</th><th>Jours</th><th>Envoyée le</th><th>Justificatif</th><th>Commentaire</th><th>Décision</th></tr></thead>
            <tbody>
              {t.enAttente.map((d) => (
                <tr key={d.id}>
                  <td>{nomComplet(d.personne)}</td><td>{type(libelleAbsence(d.type, d.type === "Maladie" ? null : d.sousType))}</td>
                  <td>{frDate(d.dateDebut)} → {frDate(d.dateFin)}</td><td>{Number(d.jours)}</td><td>{envoi(d.creeLe)}</td><td>{justif(d)}</td>
                  <td>{commentaireAffiche(d.commentaire, d.type, d.id)}{d.saisiePar !== null && <><br /><span className="badge gris">saisie par substitution</span></>}</td>
                  <td><Decision id={d.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 id="t-toutes">{rh ? "Toutes les demandes de l'entreprise" : "Toutes les demandes de l'équipe"} ({liste.total})</h2>
      <form method="get" action="/equipe#t-toutes" className="filtres grille-filtres" aria-label="Filtrer les demandes">
        <label>Collaborateur<input type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Nom ou prénom" /></label>
        {rh && <label>Service<select name="service" defaultValue={sp.service ?? ""}><option value="">Tous</option>{liste.services.map((x) => <option key={x}>{x}</option>)}</select></label>}
        <label>Type<select name="type" defaultValue={sp.type ?? ""}><option value="">Tous</option>{TYPES_ABSENCE.filter((x) => rh || x !== "Maladie").map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Statut<select name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(STATUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Envoyée du<input type="date" name="envoiDu" defaultValue={sp.envoiDu ?? ""} /></label>
        <label>Envoyée au<input type="date" name="envoiAu" defaultValue={sp.envoiAu ?? ""} /></label>
        <label>Absence du<input type="date" name="du" defaultValue={sp.du ?? ""} /></label>
        <label>Absence au<input type="date" name="au" defaultValue={sp.au ?? ""} /></label>
        <label>Trier par<select name="tri" defaultValue={sp.tri ?? "envoi"}>{Object.entries(TRIS_DEMANDES).filter(([k]) => rh || k !== "service").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Ordre<select name="sens" defaultValue={sp.sens ?? "desc"}><option value="desc">Décroissant</option><option value="asc">Croissant</option></select></label>
        <p className="boutons"><button type="submit">Filtrer</button> <Link href="/equipe#t-toutes" className="bouton secondaire">Réinitialiser</Link></p>
      </form>
      {liste.total === 0 ? <p className="sous-titre">Aucune demande ne correspond.</p> : <>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Toutes les demandes">
          <table className="large">
            <thead><tr><th>Collaborateur</th>{rh && <th>Service</th>}<th>Type</th><th>Période</th><th>Jours</th><th>Statut</th><th>Envoyée le</th><th>Justificatif</th><th>Commentaire</th></tr></thead>
            <tbody>{liste.lignes.map((d) => (
              <tr key={d.id}><td>{nomComplet(d.personne)}</td>{rh && <td>{d.personne.service}</td>}<td>{type(libelleAbsence(d.type, d.type === "Maladie" ? null : d.sousType))}</td>
                <td>{frDate(d.dateDebut)} → {frDate(d.dateFin)}</td><td>{Number(d.jours)}</td><td><span className={`badge ${d.statut === "validee" ? "vert" : d.statut === "soumise" ? "orange" : "gris"}`}>{STATUTS[d.statut] ?? d.statut}</span></td>
                <td>{envoi(d.creeLe)}</td><td>{justif(d)}</td><td>{commentaireAffiche(d.commentaire, d.type, d.id)}</td></tr>))}</tbody>
          </table>
        </div>
        {liste.pages > 1 && <nav className="pagination" aria-label="Pages des demandes">
          {liste.page > 1 && <Link href={lienPage(liste.page - 1)}>← Précédente</Link>}
          <span>Page {liste.page} sur {liste.pages}</span>
          {liste.page < liste.pages && <Link href={lienPage(liste.page + 1)}>Suivante →</Link>}
        </nav>}
      </>}

      <h2>Qui est absent cette semaine ?</h2>
      {t.absentsSemaine.length === 0 ? <p className="sous-titre">Personne n'est absent.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Collaborateur</th>{rh && <th>Service</th>}<th>Type</th><th>Période</th></tr></thead>
            <tbody>
              {t.absentsSemaine.map((d) => (
                <tr key={d.id}><td>{nomComplet(d.personne)}</td>{rh && <td>{d.personne.service}</td>}<td>{type(d.type)}</td><td>{frDate(d.dateDebut)} → {frDate(d.dateFin)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Jours d'absence ce mois-ci</h2>
      {t.joursMois.length === 0 ? <p className="sous-titre">Aucune absence validée ce mois-ci.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Collaborateur</th><th>Jours ouvrés d'absence</th></tr></thead>
            <tbody>
              {t.joursMois.map((j) => <tr key={j.personne.id}><td>{nomComplet(j.personne)}</td><td>{j.jours}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

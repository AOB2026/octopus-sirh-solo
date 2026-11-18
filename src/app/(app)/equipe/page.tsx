import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { tableauDeBord } from "@/lib/gta-db";
import { frDate } from "@/lib/gta";
import { Decision } from "./decision";
import { NavAbsences } from "@/components/nav-absences";

export default async function Equipe() {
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
            <thead><tr><th>Collaborateur</th><th>Type</th><th>Période</th><th>Jours</th><th>Commentaire</th><th>Décision</th></tr></thead>
            <tbody>
              {t.enAttente.map((d) => (
                <tr key={d.id}>
                  <td>{nomComplet(d.personne)}</td><td>{d.type}</td>
                  <td>{frDate(d.dateDebut)} → {frDate(d.dateFin)}</td><td>{Number(d.jours)}</td>
                  <td>{d.commentaire ?? ""}{d.saisiePar !== null && <><br /><span className="badge gris">saisie par substitution</span></>}</td>
                  <td><Decision id={d.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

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

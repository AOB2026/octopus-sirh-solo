import { redirect } from "next/navigation";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { derniersPassages, getReglages, indicateurs } from "@/lib/tickets-db";
import { sirhJoignable, urlSirh } from "@/lib/sirh";
import { robotConfigure } from "@/lib/planificateur";
import { Formulaire } from "@/components/formulaire";
import { passerRobot, reglerRobot } from "../../actions";

const quand = (d: Date) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "medium" });

export default async function Robot() {
  const u = await exigerSession();
  if (u.role !== "RH_ADMIN") redirect("/");
  const db = await getDb();
  const [r, passages, ind, joignable] = [await getReglages(db), await derniersPassages(db, 30), (await indicateurs(db, u))!, await sirhJoignable()];
  const sirh = urlSirh();
  return (
    <main>
      <h1>Robot</h1>
      <p className="sous-titre">Le robot surveille les demandes de changement de cycle horaire, les contrôle dans le SIRH, attend la validation d'un gestionnaire (mode supervisé) puis applique le changement et rend compte dans le ticket. Il n'accède à aucune base de données : il utilise les points d'entrée sécurisés des deux outils.</p>
      <p className="schema" aria-label="Circuit d'une demande"><span>Demande du responsable</span><i>→</i><span>Contrôle par le robot dans le SIRH</span><i>→</i><span>{r.modeCycle === "supervise" ? "Validation RH" : "Pas de validation (mode automatique)"}</span><i>→</i><span>Exécution par le robot</span><i>→</i><span>Compte rendu dans le ticket</span></p>
      <div className="kpi">
        <div className="carte"><span className="sous-titre">État</span><strong>{!robotConfigure() ? "Non configuré" : r.robotActif ? "En service" : "En pause"}</strong><span className={`badge ${joignable ? "vert" : "rouge"}`}>SIRH {joignable ? "joignable" : "injoignable"}</span></div>
        <div className="carte"><span className="sous-titre">Demandes traitées</span><strong>{ind.traitesRobot}</strong><span className="sous-titre">{ind.changementsRobot} changement{ind.changementsRobot > 1 ? "s" : ""} appliqué{ind.changementsRobot > 1 ? "s" : ""}</span></div>
        <div className="carte"><span className="sous-titre">Part automatisée</span><strong>{ind.tauxAutomatisation === null ? "—" : `${ind.tauxAutomatisation} %`}</strong><span className="sous-titre">des demandes de cycle closes</span></div>
        <div className="carte"><span className="sous-titre">Anomalies détectées</span><strong>{ind.refusRobot}</strong><span className="sous-titre">avant toute saisie</span></div>
        <div className="carte"><span className="sous-titre">Temps de saisie évité</span><strong>{ind.minutesGagnees} min</strong><span className="sous-titre">{r.minutesParChangement} min par changement</span></div>
      </div>
      <div className="grille">
        <Formulaire action={reglerRobot} bouton="Enregistrer les réglages" className="carte formulaire">
          <h3>Réglages</h3>
          <label className="case"><input type="checkbox" name="robotActif" defaultChecked={r.robotActif} /> Robot en service</label>
          <label>Mode de traitement des cycles horaires
            <select name="modeCycle" defaultValue={r.modeCycle}>
              <option value="supervise">Supervisé : un gestionnaire RH valide avant l'exécution</option>
              <option value="automatique">Automatique : exécution dès que le contrôle est conforme</option>
            </select>
          </label>
          <label>Temps moyen d'une saisie manuelle (minutes par changement)<input name="minutes" inputMode="numeric" defaultValue={r.minutesParChangement} /></label>
        </Formulaire>
        <Formulaire action={passerRobot} bouton="Lancer un passage maintenant" className="carte formulaire" variante="secondaire">
          <h3>Passage manuel</h3>
          <p className="sous-titre">Le robot passe tout seul chaque minute tant que le Guichet est éveillé, et à chaque création ou validation de demande. Ce bouton force un passage immédiat.</p>
        </Formulaire>
      </div>
      <h2>Journal des passages</h2>
      {passages.length === 0 ? <p className="carte">Aucun passage enregistré.</p> : (
        <div className="defilant" tabIndex={0} role="region" aria-label="Journal des passages du robot (défilement horizontal possible)">
          <table>
            <thead><tr><th>Date</th><th>Demandes vues</th><th>Contrôlées</th><th>Exécutées</th><th>Refusées</th><th>Erreurs techniques</th><th>Durée</th><th>Remarque</th></tr></thead>
            <tbody>{passages.map((p) => <tr key={p.id}><td>{quand(p.debut)}</td><td>{p.vus}</td><td>{p.controles}</td><td>{p.executes}</td><td>{p.refus}</td><td>{p.erreurs}</td><td>{p.dureeMs} ms</td><td>{p.message ?? (p.vus === 0 ? "Rien à traiter" : "—")}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {sirh && <p className="sous-titre">Le détail de chaque appel reçu par le SIRH est visible dans le SIRH, page <a href={`${sirh}/cycles/robot`} target="_blank" rel="noopener noreferrer">Robot et accès</a>.</p>}
    </main>
  );
}

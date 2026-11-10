import Link from "next/link";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { indicateurs, listerTickets, aujourdhui } from "@/lib/tickets-db";
import { STATUTS, TYPES, frDate, type Statut, type TypeTicket } from "@/lib/tickets";
import { BadgeStatut } from "@/components/statut";

type SP = { vue?: string };
const VUES_RH: [string, string][] = [["a_valider", "À valider"], ["manuel", "À traiter par les RH"], ["ouverts", "Toutes les ouvertes"], ["closes", "Closes"], ["toutes", "Toutes"]];
const VUES: [string, string][] = [["ouverts", "En cours"], ["a_completer", "À corriger"], ["closes", "Closes"], ["toutes", "Toutes"]];
const duree = (h: number | null) => (h === null ? "—" : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${String(h).replace(".", ",")} h` : `${Math.round(h / 24)} j`);

export default async function Accueil({ searchParams }: { searchParams: Promise<SP> }) {
  const u = await exigerSession();
  const db = await getDb();
  const rh = u.role === "RH_ADMIN";
  const vues = rh ? VUES_RH : VUES;
  const sp = await searchParams;
  const vue = sp.vue && vues.some(([k]) => k === sp.vue) ? sp.vue : "ouverts";
  const tous = await listerTickets(db, u);
  const ouvert = (s: string) => STATUTS[s as Statut]?.ouvert;
  const filtre = (v: string) => tous.filter((t) => v === "toutes" ? true : v === "ouverts" ? ouvert(t.statut) : v === "closes" ? !ouvert(t.statut) : v === "manuel" ? (["nouveau", "en_cours"].includes(t.statut) && !TYPES[t.type as TypeTicket]?.automatisable) || t.statut === "echec" : t.statut === v);
  const lignes = filtre(vue);
  const ind = await indicateurs(db, u);
  const jour = aujourdhui();
  return (
    <main>
      <h1>{rh ? "File des demandes" : "Mes demandes"}</h1>
      <p className="sous-titre">{rh ? "Toutes les demandes adressées au service RH. Les changements de cycle horaire sont contrôlés puis exécutés dans le SIRH par le robot." : "Suivez ici l'avancement de vos demandes au service RH."}</p>
      {ind && (
        <div className="kpi">
          <div className="carte"><span className="sous-titre">Demandes ouvertes</span><strong>{ind.ouverts}</strong>{ind.enRetard > 0 && <span className="badge rouge">{ind.enRetard} en retard</span>}</div>
          <div className="carte"><span className="sous-titre">À valider</span><strong>{ind.parStatut.a_valider}</strong></div>
          <div className="carte"><span className="sous-titre">Traitées par le robot</span><strong>{ind.traitesRobot}</strong><span className="sous-titre">{ind.changementsRobot} changement{ind.changementsRobot > 1 ? "s" : ""} de cycle</span></div>
          <div className="carte"><span className="sous-titre">Temps de saisie évité</span><strong>{ind.minutesGagnees >= 120 ? `${String(Math.round(ind.minutesGagnees / 6) / 10).replace(".", ",")} h` : `${ind.minutesGagnees} min`}</strong></div>
          <div className="carte"><span className="sous-titre">Délai moyen</span><strong>{duree(ind.delaiMoyenRobotH)}</strong><span className="sous-titre">avec le robot · {duree(ind.delaiMoyenHumainH)} sans</span></div>
        </div>
      )}
      <p className="boutons"><Link className="btn" href="/nouvelle">Nouvelle demande</Link></p>
      <nav className="filtres" aria-label="Filtrer les demandes">
        {vues.map(([k, lib]) => <Link key={k} href={`/?vue=${k}`} aria-current={vue === k ? "page" : undefined}>{lib} ({filtre(k).length})</Link>)}
      </nav>
      {lignes.length === 0 ? <p className="carte">Aucune demande dans cette vue.</p> : (
        <div className="defilant" tabIndex={0} role="region" aria-label="Liste des demandes (défilement horizontal possible)">
          <table>
            <thead><tr><th>N°</th><th>Demande</th><th>Type</th>{rh && <th>Demandeur</th>}<th>État</th><th>Créée le</th><th>Échéance</th></tr></thead>
            <tbody>
              {lignes.map((t) => (
                <tr key={t.id}>
                  <td><Link href={`/tickets/${t.numero}`}>{t.numero}</Link></td>
                  <td>{t.titre}</td><td>{TYPES[t.type as TypeTicket]?.libelle ?? t.type}</td>{rh && <td>{t.demandeur}</td>}
                  <td><BadgeStatut statut={t.statut} />{t.traitePar === "robot" && <> <span className="badge robot">Robot</span></>}</td>
                  <td>{frDate(t.creeLe.toISOString())}</td>
                  <td>{frDate(t.echeance)}{ouvert(t.statut) && t.echeance && t.echeance < jour ? <> <span className="badge rouge">en retard</span></> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

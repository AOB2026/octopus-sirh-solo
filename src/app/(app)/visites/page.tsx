import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { suiviVisites } from "@/lib/visites-db";
import { frDate } from "@/lib/gta";
import { FENETRE_JOURS } from "@/lib/visites";
import { LigneVisite } from "./ligne";

const BADGE = { jamais: ["Aucune visite", "badge rouge"], en_retard: ["En retard", "badge rouge"], a_planifier: ["À planifier", "badge orange"], a_jour: ["À jour", "badge vert"] } as const;

export default async function Visites({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const { vue } = await searchParams;
  const db = await getDb();
  const ref = await getDateReference(db);
  const toutes = (await suiviVisites(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date))!;
  const aTraiter = toutes.filter((x) => x.etat.statut !== "a_jour");
  const liste = vue === "toutes" ? toutes : aTraiter;
  const nb = (st: string) => toutes.filter((x) => x.etat.statut === st).length;
  return (
    <main>
      <h1>Visites médicales</h1>
      <p className="sous-titre">Suivi des dates uniquement (jamais le contenu médical). Prochaine échéance = dernière visite + 5 ans (hypothèse pédagogique). Freelances exclus. Date de référence : {frDate(ref.date)}.</p>
      <div className="grille">
        <section className="carte"><h2>{nb("en_retard")}</h2><p>en retard</p></section>
        <section className="carte"><h2>{nb("a_planifier")}</h2><p>à planifier dans les {FENETRE_JOURS} jours</p></section>
        <section className="carte"><h2>{nb("jamais")}</h2><p>sans visite enregistrée</p></section>
        <section className="carte"><h2>{nb("a_jour")}</h2><p>à jour</p></section>
      </div>
      <p className="boutons">
        <Link href="/visites" aria-current={vue !== "toutes" ? "page" : undefined}>À traiter ({aTraiter.length})</Link>
        <Link href="/visites?vue=toutes" aria-current={vue === "toutes" ? "page" : undefined}>Toutes ({toutes.length})</Link>
        <a href="/api/visites/export">Exporter pour la médecine du travail (CSV)</a>
      </p>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
        <table>
          <thead><tr><th>Collaborateur</th><th>Service</th><th>Dernière visite</th><th>Échéance</th><th>Situation</th><th>Enregistrer une visite</th></tr></thead>
          <tbody>
            {liste.map((x) => (
              <tr key={x.idCollaborateur}>
                <td><Link href={`/collaborateurs/${x.idCollaborateur}`}>{x.prenom} {x.nom}</Link></td><td>{x.service}</td>
                <td>{x.etat.derniere ? `${frDate(x.etat.derniere)} (${x.etat.type})` : "—"}</td>
                <td>{frDate(x.etat.echeance)}{x.etat.joursRestants !== null && <><br /><span className="sous-titre">{x.etat.joursRestants < 0 ? `dépassée de ${-x.etat.joursRestants} j` : `dans ${x.etat.joursRestants} j`}</span></>}</td>
                <td><span className={BADGE[x.etat.statut][1]}>{BADGE[x.etat.statut][0]}</span></td>
                <td><LigneVisite id={x.idCollaborateur} nom={`${x.prenom} ${x.nom}`} dateRef={ref.date} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

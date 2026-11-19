import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { listerNotifications } from "@/lib/notifications-db";
import { ouvrirNotification, toutMarquerLu } from "./actions";

export const dynamic = "force-dynamic";

export default async function Notifications() {
  const s = await exigerSession();
  const liste = await listerNotifications(await getDb(), s.idUtilisateur);
  const nonLues = liste.filter((n) => !n.lue).length;
  return (
    <main>
      <div className="page-entete">
        <h1>Notifications</h1>
        {nonLues > 0 && <form action={toutMarquerLu}><button type="submit" className="secondaire petit">Tout marquer comme lu</button></form>}
      </div>
      <p className="sous-titre">{nonLues > 0 ? `${nonLues} non lue${nonLues > 1 ? "s" : ""}.` : "Vous êtes à jour."}</p>
      {liste.length === 0 ? <div className="vide">Aucune notification pour le moment. Vous serez prévenu ici des demandes à traiter et des décisions qui vous concernent.</div> : (
        <ul className="liste-simple">
          {liste.map((n) => (
            <li key={n.id} className={n.lue ? "" : "non-lue"}>
              <strong>{n.lien ? <form action={ouvrirNotification.bind(null, n.id)} className="form-lien"><button type="submit" className="bouton-lien">{n.titre}</button></form> : n.titre}</strong>
              {n.message && <span style={{ color: "var(--discret)" }}>{n.message}</span>}
              <span className="meta">{new Date(n.creeLe).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

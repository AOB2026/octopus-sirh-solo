import Link from "next/link";
import { count } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { porteeCollaborateurs } from "@/lib/droits";
import { alertesPour } from "@/lib/adp-db";
import { getDateReference } from "@/lib/parametres";

export default async function Accueil({ searchParams }: { searchParams: Promise<{ acces?: string }> }) {
  const s = await exigerSession();
  const { acces } = await searchParams;
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(collaborateurs).where(porteeCollaborateurs(s));
  const alertes = s.role === "COLLABORATEUR" ? [] : await alertesPour(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, (await getDateReference(db)).date);
  const urgentes = alertes.filter((a) => a.urgence === "rouge").length;
  return (
    <main>
      <h1>Bonjour {s.prenom}</h1>
      {acces === "refuse" && <p className="erreur" role="alert">Vous n'avez pas accès à cette page.</p>}
      <div className="grille">
        <section className="carte">
          <h2>{s.role === "COLLABORATEUR" ? "Mon dossier" : s.role === "MANAGER" ? "Mon équipe" : "Effectif de l'entreprise"}</h2>
          <p>{n} {n > 1 ? "fiches accessibles" : "fiche accessible"}</p>
          <p><Link href="/collaborateurs">Consulter</Link></p>
        </section>
        {s.role !== "COLLABORATEUR" && (
          <section className="carte">
            <h2>Alertes</h2>
            <p>{alertes.length === 0 ? "Aucune échéance à traiter." : `${alertes.length} à traiter, dont ${urgentes} urgente${urgentes > 1 ? "s" : ""}.`}</p>
            <p><Link href="/alertes">Voir les alertes</Link></p>
          </section>
        )}
        {s.role === "RH_ADMIN" && (
          <section className="carte">
            <h2>Paie</h2>
            <p>Périodes, variables, bulletins et masse salariale (simulation).</p>
            <p><Link href="/paie">Ouvrir la paie</Link></p>
          </section>
        )}
        {s.role === "RH_ADMIN" && (
          <section className="carte">
            <h2>Import des collaborateurs</h2>
            <p>Charger ou mettre à jour le fichier CSV.</p>
            <p><Link href="/import">Ouvrir l'import</Link></p>
          </section>
        )}
      </div>
    </main>
  );
}

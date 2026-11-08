import Link from "next/link";
import { exigerSession } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { frDate } from "@/lib/gta";
import { alertesPour } from "@/lib/adp-db";
import { deconnexion } from "../actions";

export const dynamic = "force-dynamic";

const LIBELLE = { RH_ADMIN: "Administrateur RH", MANAGER: "Manager", COLLABORATEUR: "Collaborateur" } as const;

export default async function MiseEnPageApp({ children }: { children: React.ReactNode }) {
  const s = await exigerSession();
  const db = await getDb();
  const ref = await getDateReference(db);
  const nbAlertes = s.role === "COLLABORATEUR" ? 0 : (await alertesPour(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ref.date)).length;
  return (
    <>
      {ref.simulee && <div className="bandeau-simulation" role="status">Date de référence simulée : {frDate(ref.date)}</div>}
      <header className="entete">
        <Link href="/accueil" className="marque">Octopus</Link>
        <nav>
          <Link href="/accueil">Accueil</Link>
          <Link href="/collaborateurs">{s.role === "COLLABORATEUR" ? "Mon dossier" : "Collaborateurs"}</Link>
          <Link href="/organigramme">Organigramme</Link>
          <Link href="/absences">Absences</Link>
          {s.role !== "COLLABORATEUR" && <Link href="/equipe">{s.role === "RH_ADMIN" ? "Suivi des absences" : "Mon équipe"}</Link>}
          {s.role !== "COLLABORATEUR" && <Link href="/alertes">Alertes{nbAlertes > 0 && <span className="pastille" aria-label={`${nbAlertes} à traiter`}>{nbAlertes}</span>}</Link>}
          {s.role === "RH_ADMIN" && <Link href="/effectifs">Effectifs</Link>}
          {s.role === "RH_ADMIN" && <Link href="/visites">Visites médicales</Link>}
          {s.role === "RH_ADMIN" && <Link href="/paie">Paie</Link>}
          {s.role === "RH_ADMIN" && <Link href="/import">Import CSV</Link>}
          {s.role === "RH_ADMIN" && <Link href="/reglages">Réglages</Link>}
        </nav>
        <div className="utilisateur">
          <span>{s.prenom} {s.nom} · <em>{LIBELLE[s.role]}</em></span>
          <Link href="/compte">Mon compte</Link>
          <form action={deconnexion}><button type="submit" className="lien">Déconnexion</button></form>
        </div>
      </header>
      {children}
    </>
  );
}

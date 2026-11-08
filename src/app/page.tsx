import Image from "next/image";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

async function baseJoignable() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

const MODULES = [
  { nom: "GTA", texte: "Temps et activités : absences, congés, calendrier d'équipe, validation par le manager." },
  { nom: "Administration du personnel", texte: "Dossier salarié, alertes d'échéances, documents, organigramme, visites médicales." },
  { nom: "Paie", texte: "Variables mensuelles, bulletin simplifié, masse salariale (simulation)." },
  { nom: "Formation", texte: "Catalogue, sessions, inscriptions, habilitations obligatoires et bilan annuel." },
  { nom: "Recrutement", texte: "Offres, pipeline Kanban des candidats, entretiens et onboarding." },
  { nom: "Entretiens & performance", texte: "Campagnes d'entretiens, objectifs, matrice 9-box." },
];

export default async function Accueil() {
  const ok = await baseJoignable();
  return (
    <main>
      <Image
        className="banniere"
        src="/octopus-banner.jpg"
        alt="Logo Octopus"
        width={1738}
        height={905}
        priority
        sizes="(max-width: 960px) 100vw, 960px"
      />
      <h1>Octopus</h1>
      <p className="sous-titre">SIRH pédagogique · grande distribution · convention collective IDCC 2216</p>
      <div className="grille">
        {MODULES.map((m) => (
          <section className="carte" key={m.nom}>
            <h2>{m.nom}</h2>
            <p>{m.texte}</p>
          </section>
        ))}
      </div>
      <p><Link href="/login"><button type="button">Se connecter</button></Link></p>
      <div className="etat" role="status">
        <span className={ok ? "pastille ok" : "pastille"} />
        {ok ? "Application et base de données opérationnelles" : "Base de données injoignable"}
      </div>
      <footer>Octopus · SIRH pédagogique · données fictives uniquement</footer>
    </main>
  );
}

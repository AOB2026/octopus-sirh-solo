import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { coffreComptes } from "@/db/schema";
import { sessionCoffre } from "@/lib/coffre-session";
import { CATEGORIES_COFFRE, documentsCoffre } from "@/lib/coffre-db";
import { ConnexionCoffre } from "./formulaires";
import { deconnexionCoffreAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function Coffre() {
  const id = await sessionCoffre(), db = await getDb();
  const [c] = id ? await db.select().from(coffreComptes).where(eq(coffreComptes.id, id)) : [];
  if (!c || !c.actif) return (
    <main className="etroit">
      <h1>Connexion à votre coffre-fort</h1>
      <p className="sous-titre">Identifiants personnels, distincts de ceux du portail RH.</p>
      <ConnexionCoffre />
    </main>
  );
  const docs = await documentsCoffre(db, c.id);
  const cats = Object.keys(CATEGORIES_COFFRE) as (keyof typeof CATEGORIES_COFFRE)[];
  return (
    <main>
      <div className="page-entete"><h1>Mes documents</h1><form action={deconnexionCoffreAction}><button type="submit" className="secondaire">Se déconnecter</button></form></div>
      <p className="sous-titre">{c.email.endsWith("@coffre.nereis.fr") ? "Accès direct depuis le portail RH" : c.email} · {docs.length} document(s). Vos documents restent disponibles après votre départ de l&apos;entreprise.</p>
      {docs.length === 0 && <p className="vide">Aucun document pour l&apos;instant.</p>}
      {cats.filter((k) => docs.some((d) => d.categorie === k)).map((k) => (
        <section key={k} aria-labelledby={`c-${k}`}>
          <h2 id={`c-${k}`}>{CATEGORIES_COFFRE[k]}</h2>
          <ul className="liste-simple">{docs.filter((d) => d.categorie === k).map((d) => <li key={d.id}><div><a href={`/coffre/document/${d.id}`}>{d.titre}</a> {d.titre.startsWith("Bulletin expliqué") && <span className="badge">avec explications</span>} <small>· {d.dateDocument ? d.dateDocument.split("-").reverse().join("/") : ""}</small></div></li>)}</ul>
        </section>
      ))}
    </main>
  );
}

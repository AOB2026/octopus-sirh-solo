import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { bibliotheque } from "@/lib/courriers-db";
import { CATEGORIES_DOCUMENT } from "@/lib/adp-db";
import { frDate } from "@/lib/gta";
import { OngletsDocuments } from "./onglets";

export const dynamic = "force-dynamic";

export default async function Bibliotheque({ searchParams }: { searchParams: Promise<{ q?: string; categorie?: string; service?: string; origine?: string; page?: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const { q = "", categorie = "", service = "", origine = "", page = "1" } = await searchParams;
  const db = await getDb();
  const b = (await bibliotheque(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, { q, categorie, service, genere: origine === "generes" ? true : origine === "deposes" ? false : undefined, page: Math.max(1, Number(page) || 1) }))!;
  const services = (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs).orderBy(asc(collaborateurs.codeService))).map((x) => x.c);
  const lien = (p: number) => `/documents?${new URLSearchParams({ ...(q && { q }), ...(categorie && { categorie }), ...(service && { service }), ...(origine && { origine }), page: String(p) })}`;
  return (
    <main>
      <h1>Centre de documents</h1>
      <p className="sous-titre">{b.total} document{b.total > 1 ? "s" : ""} dans les dossiers du personnel. Les courriers générés sont archivés automatiquement dans le dossier du collaborateur concerné.</p>
      <OngletsDocuments actif="bibliotheque" />
      <form className="filtres" method="get">
        <input name="q" defaultValue={q} placeholder="Rechercher un nom ou un document" aria-label="Recherche" />
        <select name="categorie" defaultValue={categorie} aria-label="Catégorie"><option value="">Toutes les catégories</option>{CATEGORIES_DOCUMENT.map((c) => <option key={c}>{c}</option>)}</select>
        <select name="service" defaultValue={service} aria-label="Service"><option value="">Tous les services</option>{services.map((c) => <option key={c}>{c}</option>)}</select>
        <select name="origine" defaultValue={origine} aria-label="Origine"><option value="">Déposés et générés</option><option value="generes">Générés</option><option value="deposes">Déposés</option></select>
        <button type="submit">Filtrer</button>
      </form>
      {b.lignes.length === 0 ? <p className="vide">Aucun document ne correspond.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Document</th><th>Collaborateur</th><th>Service</th><th>Catégorie</th><th>Ajouté le</th><th>Taille</th></tr></thead>
          <tbody>{b.lignes.map((d) => (
            <tr key={d.id}>
              <td><a href={`/api/documents/${d.id}`}>{d.nomFichier}</a>{d.genere && <> <span className="badge gris">généré</span></>}</td>
              <td><Link href={`/collaborateurs/${d.idCollaborateur}`}>{d.prenom} {d.nom}</Link></td>
              <td>{d.service}</td><td>{d.categorie}</td><td>{frDate(d.creeLe.toISOString().slice(0, 10))}</td>
              <td>{d.taille < 1048576 ? `${Math.max(1, Math.round(d.taille / 1024))} Ko` : `${(d.taille / 1048576).toFixed(1).replace(".", ",")} Mo`}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {b.pages > 1 && <p className="pagination">{b.page > 1 && <Link href={lien(b.page - 1)}>← Précédent</Link>} Page {b.page} sur {b.pages} {b.page < b.pages && <Link href={lien(b.page + 1)}>Suivant →</Link>}</p>}
    </main>
  );
}

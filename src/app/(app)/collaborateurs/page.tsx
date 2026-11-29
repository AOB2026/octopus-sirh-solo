import Link from "next/link";
import { and, asc, count, ilike, inArray, or, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, postes } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { porteeCollaborateurs } from "@/lib/droits";

const PAR_PAGE = 25;

export default async function Liste({ searchParams }: { searchParams: Promise<{ q?: string; service?: string; contrat?: string; role?: string; page?: string }> }) {
  const s = await exigerSession();
  const { q = "", service = "", contrat = "", role = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const db = await getDb();

  const motif = q.trim() ? `%${q.trim().replace(/[%_]/g, "")}%` : null;
  const filtre = and(
    porteeCollaborateurs(s),
    service ? eq(collaborateurs.codeService, service) : undefined,
    contrat ? eq(collaborateurs.typeContrat, contrat) : undefined,
    role ? eq(collaborateurs.profilAcces, role) : undefined,
    motif ? or(ilike(collaborateurs.nom, motif), ilike(collaborateurs.prenom, motif)) : undefined,
  );
  const [{ total }] = await db.select({ total: count() }).from(collaborateurs).where(filtre);
  const lignes = await db.select({
    id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom,
    service: collaborateurs.codeService, poste: collaborateurs.intitulePoste, contrat: collaborateurs.typeContrat,
  }).from(collaborateurs).where(filtre).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom)).limit(PAR_PAGE).offset((p - 1) * PAR_PAGE);
  const services = (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs).where(porteeCollaborateurs(s)).orderBy(asc(collaborateurs.codeService))).map((x) => x.c);
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
  const codes = new Map(lignes.length ? (await db.select({ t: postes.idTitulaire, code: postes.code }).from(postes).where(and(eq(postes.statut, "pourvu"), inArray(postes.idTitulaire, lignes.map((l) => l.id))))).map((x) => [x.t, x.code]) : []);
  const lien = (n: number) => `/collaborateurs?${new URLSearchParams({ ...(q && { q }), ...(service && { service }), ...(contrat && { contrat }), ...(role && { role }), page: String(n) })}`;

  return (
    <main>
      <h1>{s.role === "COLLABORATEUR" ? "Mon dossier" : "Collaborateurs"}</h1>
      <p className="boutons"><a href="/api/export/collaborateurs?format=xlsx">Exporter en Excel</a> <a href="/api/export/collaborateurs?format=pdf">Exporter en PDF</a></p>
      <form className="filtres" method="get">
        <input name="q" defaultValue={q} placeholder="Rechercher par nom ou prénom" aria-label="Recherche" />
        <select name="service" defaultValue={service} aria-label="Service">
          <option value="">Tous les services</option>
          {services.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select name="contrat" defaultValue={contrat} aria-label="Type de contrat">
          <option value="">Tous les contrats</option>
          {["CDI", "CDD", "Alternance", "Stage", "Freelance"].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {s.role === "RH_ADMIN" && (
          <select name="role" defaultValue={role} aria-label="Rôle">
            <option value="">Tous les rôles</option>
            {["RH_ADMIN", "MANAGER", "COLLABORATEUR"].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        )}
        <button type="submit">Filtrer</button>
      </form>
      <p className="sous-titre">{total} résultat{total > 1 ? "s" : ""}</p>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
        <table>
          <thead><tr><th>N°</th><th>Nom</th><th>Service</th><th>Code poste</th><th>Poste</th><th>Contrat</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id}>
                <td>{l.id}</td>
                <td><Link href={`/collaborateurs/${l.id}`}>{l.nom} {l.prenom}</Link></td>
                <td>{l.service}</td><td>{codes.get(l.id) ?? "—"}</td><td>{l.poste}</td><td>{l.contrat}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="pagination" aria-label="Pagination">
          {p > 1 && <Link href={lien(p - 1)}>← Précédent</Link>}
          <span>Page {p} / {pages}</span>
          {p < pages && <Link href={lien(p + 1)}>Suivant →</Link>}
        </nav>
      )}
    </main>
  );
}

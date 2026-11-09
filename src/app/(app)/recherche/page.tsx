import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { chercherPersonnes } from "@/lib/recherche-db";

export const dynamic = "force-dynamic";

export default async function Recherche({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await exigerSession();
  const { q = "" } = await searchParams;
  const personnes = await chercherPersonnes(await getDb(), s, q);
  return (
    <main>
      <div className="page-entete"><h1>Recherche</h1></div>
      <form className="filtres" method="get" role="search"><input name="q" defaultValue={q} placeholder="Nom, poste, service, compétence…" aria-label="Recherche" autoFocus /><button type="submit">Rechercher</button></form>
      {q.trim().length < 2 ? <p className="sous-titre">Saisissez au moins 2 caractères. La recherche porte sur les noms, postes, services, e-mails et compétences des fiches auxquelles vous avez accès.</p> : (
        <>
          <h2 style={{ marginTop: 8 }}>Personnes ({personnes.length}{personnes.length === 30 ? "+" : ""})</h2>
          {personnes.length === 0 ? <div className="vide">Aucun résultat pour « {q} ».</div> : (
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
              <thead><tr><th>Nom</th><th>Poste</th><th>Service</th><th>Contrat</th></tr></thead>
              <tbody>{personnes.map((p) => <tr key={p.id}><td><Link href={`/collaborateurs/${p.id}`}>{p.nom} {p.prenom}</Link><br /><small style={{ color: "var(--discret)" }}>{p.email}</small></td><td>{p.poste}</td><td>{p.service}</td><td>{p.contrat}</td></tr>)}</tbody>
            </table></div>
          )}
        </>
      )}
    </main>
  );
}

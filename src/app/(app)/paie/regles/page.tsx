import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { listerRegles } from "@/lib/regles-paie-db";
import { CATEGORIES, ORIGINES, STATUTS } from "@/lib/regles-paie";
import { FormulaireRegle } from "./formulaire-regle";

export const dynamic = "force-dynamic";
const COULEUR: Record<string, string> = { brouillon: "gris", a_valider: "orange", valide: "vert", suspendu: "rouge", expire: "gris" };
const fr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");

export default async function Regles({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerRole("RH_ADMIN");
  const sp = await searchParams;
  const toutes = await listerRegles(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  const q = (sp.q ?? "").trim().toLowerCase();
  const regles = toutes.filter((r) => (!sp.origine || r.origine === sp.origine) && (!sp.statut || r.statut === sp.statut) && (!sp.categorie || r.categorie === sp.categorie)
    && (!q || `${r.code} ${r.nom} ${r.population} ${r.reference}`.toLowerCase().includes(q)));
  const aValider = toutes.filter((r) => r.statut === "a_valider").length;
  return (
    <main>
      <p><Link href="/paie">← Paie</Link></p>
      <h1>Référentiel des règles de paie</h1>
      <p className="sous-titre">Chaque règle est rattachée à une source, datée et validée par une autre personne que son auteur. Une règle validée n'est jamais modifiée : on crée une nouvelle version. Les valeurs marquées « fictive » servent à la démonstration et ne sont pas les valeurs officielles de l'IDCC 2216.</p>
      <p className="boutons"><Link href="/paie/minima">Comparaison des minima</Link><Link href="/paie/anomalies">Centre d'anomalies</Link></p>
      {aValider > 0 && <p className="avertissement" role="status">{aValider} règle{aValider > 1 ? "s" : ""} en attente de validation.</p>}
      <form className="filtres" method="get">
        <label>Recherche<input name="q" defaultValue={sp.q} /></label>
        <label>Origine<select name="origine" defaultValue={sp.origine ?? ""}><option value="">Toutes</option>{Object.entries(ORIGINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Catégorie<select name="categorie" defaultValue={sp.categorie ?? ""}><option value="">Toutes</option>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Statut<select name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{Object.entries(STATUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      <p className="sous-titre">{regles.length} règle{regles.length > 1 ? "s" : ""}</p>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Règles de paie (défilement horizontal possible)">
        <table>
          <thead><tr><th>Code</th><th>Règle</th><th>Origine</th><th>Population</th><th>Valeur</th><th>Effet</th><th>Statut</th><th>Version</th></tr></thead>
          <tbody>
            {regles.map((r) => (
              <tr key={r.id}>
                <td><code>{r.code}</code></td>
                <td><Link href={`/paie/regles/${r.id}`}>{r.nom}</Link>{r.fictive && <> <span className="badge orange">Fictive</span></>}<br /><span className="sous-titre">{r.reference}</span></td>
                <td>{ORIGINES[r.origine]}</td><td>{r.population === "*" ? "Tous" : r.population}</td>
                <td>{r.valeur === null ? "" : `${r.valeur.toLocaleString("fr-FR")} ${r.unite}`}</td>
                <td>{fr(r.dateEffet)}{r.dateFin ? ` → ${fr(r.dateFin)}` : ""}</td>
                <td><span className={`badge ${COULEUR[r.statut]}`}>{STATUTS[r.statut]}</span></td><td>{r.version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Nouvelle règle</h2>
      <FormulaireRegle bouton="Créer le brouillon" />
    </main>
  );
}

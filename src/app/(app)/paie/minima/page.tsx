import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { tableauMinima } from "@/lib/regles-paie-db";
import { libelleMois } from "@/lib/paie";

export const dynamic = "force-dynamic";
const e = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export default async function Minima({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await exigerRole("RH_ADMIN");
  const sp = await searchParams, db = await getDb();
  const choix = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mois ?? "") ? sp.mois! : (await getDateReference(db)).date.slice(0, 7);
  const [a, m] = choix.split("-").map(Number);
  const toutes = await tableauMinima(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, a, m);
  const lignes = toutes.filter((l) => (sp.ecarts !== "1" || !l.c.conforme) && (!sp.classification || l.classification === sp.classification));
  const nonConformes = toutes.filter((l) => !l.c.conforme).length, classes = [...new Set(toutes.map((l) => l.classification))].sort();
  return (
    <main>
      <p><Link href="/paie">← Paie</Link> · <Link href="/paie/regles">Référentiel des règles</Link></p>
      <h1>Comparaison des minima · {libelleMois(a, m)}</h1>
      <p className="sous-titre">Minimum légal (SMIC proratisé), minimum conventionnel et minimum d'entreprise issus des règles validées, salaire contractuel et salaire de base du dernier bulletin validé, pour le temps de travail de chaque salarié. Le minimum applicable est le plus élevé. Les minima fictifs de démonstration ne sont jamais bloquants.</p>
      <p className={nonConformes ? "avertissement" : "succes"} role="status">{nonConformes ? `${nonConformes} salarié${nonConformes > 1 ? "s" : ""} sous le minimum applicable.` : "Aucun salaire sous le minimum applicable."}</p>
      <form className="filtres" method="get">
        <label>Mois<input type="month" name="mois" defaultValue={choix} /></label>
        <label>Classification<select name="classification" defaultValue={sp.classification ?? ""}><option value="">Toutes</option>{classes.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="case"><input type="checkbox" name="ecarts" value="1" defaultChecked={sp.ecarts === "1"} /> Écarts seulement</label>
        <button type="submit" className="secondaire">Filtrer</button>
      </form>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Comparaison des minima (défilement horizontal possible)">
        <table>
          <thead><tr><th>Salarié</th><th>Classification</th><th>Temps</th><th>Légal</th><th>Conventionnel</th><th>Entreprise</th><th>Contractuel</th><th>Versé</th><th>Applicable</th><th>Écart</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id}>
                <td><Link href={`/collaborateurs/${l.id}`}>{l.prenom} {l.nom}</Link></td>
                <td>{l.classification}</td><td>{Math.round(l.tauxTemps * 100)} %</td>
                <td>{l.c.legal ? e(l.c.legal) : "non applicable"}</td>
                <td>{l.c.conventionnel ? <>{e(l.c.conventionnel.valeur)}{l.c.conventionnel.regle.fictive && <> <span className="badge orange">fictif</span></>}</> : "—"}</td>
                <td>{l.c.entreprise ? e(l.c.entreprise.valeur) : "—"}</td>
                <td>{e(l.c.contractuel)}</td><td>{e(l.c.verse)}</td>
                <td title={l.c.source}>{e(l.c.applicable)}</td>
                <td className={l.c.conforme ? undefined : "ecart-negatif"}>{l.c.conforme ? "✔ " : "✖ "}{e(l.c.ecart)}{l.c.conflits.length ? " · règles concurrentes" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

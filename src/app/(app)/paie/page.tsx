import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { getDateReference } from "@/lib/parametres";
import { listerPeriodes } from "@/lib/paie-db";
import { libelleMois } from "@/lib/paie";
import { FormulaireOuverture } from "./ouverture";

export default async function Paie() {
  await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const periodes = await listerPeriodes(db);
  const [a, m] = ref.split("-").map(Number);
  return (
    <main>
      <h1>Paie</h1>
      <p className="sous-titre">Paie complète 2026 (simulation pédagogique d'après les barèmes publiés) ou paie simplifiée. Les freelances ne sont pas payés par ce module.</p>
      <p className="boutons"><Link href="/paie/dossiers">Dossiers de paie</Link><Link href="/paie/retenues">Retenues sur salaire</Link><Link href="/paie/simulateur">Simulateur brut/net</Link><Link href="/paie/reglementaire">Paramètres de la paie complète</Link><Link href="/paie/parametres">Paramètres de la paie simplifiée</Link><Link href="/paie/masse">Masse salariale</Link></p>
      <h2>Périodes de paie</h2>
      {periodes.length === 0 ? <p className="sous-titre">Aucune période ouverte.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)">
          <table>
            <thead><tr><th>Période</th><th>Type</th><th>Statut</th><th></th></tr></thead>
            <tbody>
              {periodes.map((p) => (
                <tr key={p.id}>
                  <td>{libelleMois(p.annee, p.mois)}</td>
                  <td><span className={`badge ${p.moteur === "complet" ? "bleu" : "gris"}`}>{p.moteur === "complet" ? "Complète" : "Simplifiée"}</span></td>
                  <td><span className={`badge ${p.statut === "validee" ? "vert" : "orange"}`}>{p.statut === "validee" ? "Validée" : "En cours"}</span></td>
                  <td><Link href={`/paie/${p.id}`}>{p.statut === "validee" ? "Consulter" : "Préparer"}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Ouvrir une période</h2>
      <FormulaireOuverture annee={a} mois={m} />
    </main>
  );
}

import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { listerDossiers } from "@/lib/paie-reg-db";
import { LIBELLE_MODE_PAS, masquerIban } from "@/lib/paie-admin";

export default async function Dossiers() {
  const s = await exigerRole("RH_ADMIN");
  const l = await listerDossiers(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  const incomplets = l.filter((d) => d.manques.length > 0).length;
  return (
    <main>
      <p><Link href="/paie">← Paie</Link></p>
      <h1>Dossiers de paie</h1>
      <p className="sous-titre">Données administratives de paie de chaque salarié : numéro de Sécurité sociale, coordonnées bancaires, prélèvement à la source, mutuelle, titres-restaurant, éléments récurrents. {incomplets > 0 ? `${incomplets} dossier${incomplets > 1 ? "s" : ""} à compléter.` : "Tous les dossiers sont complets."}</p>
      <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Dossiers de paie (défilement horizontal possible)">
        <table>
          <thead><tr><th>Collaborateur</th><th>Service</th><th>Contrat</th><th>Catégorie</th><th>IBAN</th><th>Prélèvement à la source</th><th>État</th><th></th></tr></thead>
          <tbody>
            {l.map((d) => (
              <tr key={d.id}>
                <td>{d.prenom} {d.nom}</td><td>{d.service}</td><td>{d.typeContrat}</td><td>{d.categorie.replace("_", "-")}</td>
                <td>{masquerIban(d.iban) || "—"}</td><td>{LIBELLE_MODE_PAS[d.pasMode]}</td>
                <td>{d.manques.length === 0 ? <span className="badge vert">Complet</span> : <span className="badge orange" title={d.manques.join(", ")}>{d.manques.length} manque{d.manques.length > 1 ? "s" : ""}</span>}</td>
                <td><Link href={`/paie/dossiers/${d.id}`}>Ouvrir</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

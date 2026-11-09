import { and, asc, eq, ne } from "drizzle-orm";
import Link from "next/link";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { listerObjectifs, type Acteur } from "@/lib/performance-db";
import { LIBELLE_OBJECTIF, objectifEnRetard, type StatutObjectif } from "@/lib/performance";
import { frDate } from "@/lib/gta";
import { OngletsPerformance } from "../onglets";
import { FormulaireObjectif, SuiviObjectif } from "../formulaires";

export const dynamic = "force-dynamic";

export default async function Objectifs() {
  const s = await exigerSession();
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const liste = await listerObjectifs(db, a);
  const gere = s.role !== "COLLABORATEUR";
  const personnes = gere ? (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs)
    .where(and(ne(collaborateurs.statut, "sorti"), s.role === "RH_ADMIN" ? undefined : eq(collaborateurs.idManager, s.idCollaborateur ?? -1))).orderBy(asc(collaborateurs.nom))).map((p) => ({ valeur: String(p.id), libelle: `${p.nom} ${p.prenom}` })) : [];
  const enRetard = liste.filter((x) => objectifEnRetard(x.o, ref)).length;
  return (
    <main>
      <div className="page-entete"><h1>Entretiens et performance</h1></div>
      <OngletsPerformance actif="objectifs" role={s.role} />
      <p className="sous-titre">{liste.length} objectif{liste.length > 1 ? "s" : ""}{enRetard > 0 ? ` · ${enRetard} en retard` : ""}</p>
      {liste.length === 0 ? <div className="vide">Aucun objectif pour le moment.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Collaborateur</th><th>Objectif</th><th>Échéance</th><th>Progression</th><th>Mise à jour</th></tr></thead>
          <tbody>{liste.map((x) => {
            const retard = objectifEnRetard(x.o, ref);
            const libre = s.role !== "COLLABORATEUR" || s.idCollaborateur !== x.o.idCollaborateur;
            return (
              <tr key={x.o.id}>
                <td>{x.c.prenom} {x.c.nom}</td>
                <td><strong>{x.o.intitule}</strong>{x.o.description && <><br /><small style={{ color: "var(--discret)" }}>{x.o.description}</small></>}</td>
                <td>{frDate(x.o.echeance)}{retard && <> <span className="badge rouge">En retard</span></>}</td>
                <td><progress value={x.o.avancement} max={100} aria-label={`${x.o.avancement} %`} /> {x.o.avancement} %<br /><span className={`badge ${x.o.statut === "atteint" ? "vert" : x.o.statut === "en_cours" ? "bleu" : "gris"}`}>{LIBELLE_OBJECTIF[x.o.statut as StatutObjectif]}</span></td>
                <td><SuiviObjectif id={x.o.id} avancement={x.o.avancement} statut={x.o.statut} libre={libre} /></td>
              </tr>);
          })}</tbody>
        </table></div>
      )}
      {gere && personnes.length > 0 && (<><h2>Fixer un objectif</h2><FormulaireObjectif personnes={personnes} /></>)}
      <p className="estimation"><Link href="/performance">Les objectifs fixés lors d'un entretien apparaissent aussi sur sa fiche.</Link></p>
    </main>
  );
}

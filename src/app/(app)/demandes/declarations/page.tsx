import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { fileDeclarations, mesDeclarations } from "@/lib/declarations-db";
import { STATUTS_DECL, TYPES_DECL, estTypeDecl, resumeDeclaration, type StatutDecl } from "@/lib/declarations";
import { FormulaireAction } from "@/components/formulaire-action";
import { FormulaireDeclaration } from "./formulaire";
import { annulerDeclarationAction, traiterDeclarationAction } from "../declarations-actions";

export const dynamic = "force-dynamic";
const jour = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
const lib = (t: string) => (estTypeDecl(t) ? TYPES_DECL[t].libelle : t);
const COUL: Record<StatutDecl, string> = { soumise: "orange", appliquee: "vert", refusee: "rouge", annulee: "gris" };

/** Déclarations de changement de situation (lot 48). */
export default async function Declarations() {
  const s = await exigerSession(), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const mes = await mesDeclarations(db, a);
  const file = (await fileDeclarations(db, a)) ?? [];
  const aTraiter = file.filter((x) => x.d.statut === "soumise");
  const traitees = file.filter((x) => x.d.statut !== "soumise").reverse().slice(0, 30);
  return (
    <main>
      <p><Link href="/demandes">← Démarches RH</Link></p>
      <h1>Déclarer un changement de situation</h1>
      <p className="sous-titre">Nom, coordonnées bancaires, adresse, naissance, situation familiale, coordonnées personnelles. Votre dossier est mis à jour après validation par la RH ; l&apos;ancienne valeur est conservée.</p>
      {s.role === "RH_ADMIN" && (
        <section aria-labelledby="t-valider">
          <h2 id="t-valider">À valider ({aTraiter.length})</h2>
          {aTraiter.length === 0 ? <p className="vide">Aucune déclaration en attente.</p> : (
            <ul className="liste-simple">{aTraiter.map((x) => (
              <li key={x.d.id} className="declaration-rh">
                <div><strong>{x.prenom} {x.nom}</strong> <small>({x.service})</small> · {lib(x.d.type)} · <small>le {jour(x.d.creeLe)}</small>
                  <p>{resumeDeclaration(x.d.type, x.d.donnees, true)}</p>
                  {x.d.justificatifNom && <p><a href={`/api/declarations/${x.d.id}`}>Voir le justificatif ({x.d.justificatifNom})</a></p>}</div>
                <FormulaireAction action={traiterDeclarationAction} afficherBouton={false} className="formulaire en-ligne">
                  <input type="hidden" name="id" value={x.d.id} />
                  <label>Motif (si refus)<input name="motif" maxLength={300} /></label>
                  <div className="boutons"><button type="submit" name="decision" value="appliquee">Valider et appliquer</button><button type="submit" name="decision" value="refusee" className="secondaire">Refuser</button></div>
                </FormulaireAction>
              </li>))}</ul>
          )}
          {traitees.length > 0 && <details><summary>Dernières déclarations traitées</summary>
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Déclarations traitées"><table><thead><tr><th>Personne</th><th>Déclaration</th><th>État</th><th>Le</th><th>Ancienne valeur</th></tr></thead>
              <tbody>{traitees.map((x) => <tr key={x.d.id}><td>{x.prenom} {x.nom}</td><td>{lib(x.d.type)}</td><td><span className={`badge ${COUL[x.d.statut as StatutDecl]}`}>{STATUTS_DECL[x.d.statut as StatutDecl]}</span></td><td>{x.d.traiteLe ? jour(x.d.traiteLe) : "—"}</td><td>{x.d.ancien ? Object.entries(x.d.ancien).map(([k, v]) => `${k} : ${v ?? "vide"}`).join(", ") : "—"}</td></tr>)}</tbody></table></div>
          </details>}
        </section>
      )}
      {s.idCollaborateur !== null && <>
        <h2>Nouvelle déclaration</h2>
        <FormulaireDeclaration />
        <h2>Mes déclarations</h2>
        {mes.length === 0 ? <p className="vide">Aucune déclaration pour l&apos;instant.</p> : (
          <ul className="liste-simple">{mes.map((x) => (
            <li key={x.d.id}>
              <div><strong>{lib(x.d.type)}</strong> <span className={`badge ${COUL[x.d.statut as StatutDecl]}`}>{STATUTS_DECL[x.d.statut as StatutDecl]}</span> <small>· le {jour(x.d.creeLe)}</small>
                <p className="sous-titre">{resumeDeclaration(x.d.type, x.d.donnees, false)}</p>
                {x.d.motif && <p>Réponse des RH : {x.d.motif}</p>}</div>
              {x.d.statut === "soumise" && <form action={annulerDeclarationAction.bind(null, x.d.id)}><button type="submit" className="secondaire">Annuler</button></form>}
            </li>))}</ul>
        )}
      </>}
    </main>
  );
}

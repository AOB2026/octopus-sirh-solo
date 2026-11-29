import Link from "next/link";
import { getDb } from "@/db";
import { compterDeclarations, mesDeclarations } from "@/lib/declarations-db";
import { STATUTS_DECL, TYPES_DECL, estTypeDecl, resumeDeclaration, type StatutDecl } from "@/lib/declarations";
import { FormulaireDeclaration } from "./declarations/formulaire";
import { annulerDeclarationAction } from "./declarations-actions";
import { exigerSession } from "@/lib/session";
import { fileDemandesAdmin, mesDemandesAdmin } from "@/lib/demandes-admin-db";
import { COULEUR_STATUT_DEMANDE, LIBELLE_STATUT_DEMANDE, TYPES_DEMANDE, estType, type StatutDemande } from "@/lib/demandes-admin";
import { frDate } from "@/lib/gta";
import { BoutonAnnuler, FormulaireDemande, TraitementDemande } from "./formulaires";

export const dynamic = "force-dynamic";
const jour = (d: Date) => frDate(d.toISOString().slice(0, 10));
const libelle = (t: string) => (estType(t) ? TYPES_DEMANDE[t].libelle : t);
const libDecl = (t: string) => (estTypeDecl(t) ? TYPES_DECL[t].libelle : t);
const COUL_DECL: Record<StatutDecl, string> = { soumise: "orange", appliquee: "vert", refusee: "rouge", annulee: "gris" };

export default async function Demandes() {
  const s = await exigerSession();
  const db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const mes = await mesDemandesAdmin(db, a);
  const nbDecl = await compterDeclarations(db, a);
  const mesDecl = await mesDeclarations(db, a);
  const file = s.role === "RH_ADMIN" ? (await fileDemandesAdmin(db, a))! : [];
  const aTraiter = file.filter((x) => x.d.statut === "soumise");
  const historique = file.filter((x) => x.d.statut !== "soumise").slice(0, 30);
  return (
    <main>
      <h1>Démarches RH</h1>
      <p className="sous-titre">Demandez une attestation, adressez une demande aux RH ou déclarez un changement de situation ; suivez ici leur traitement.</p>
      {s.idCollaborateur !== null && (
        <section aria-labelledby="t-statut">
          <h2 id="t-statut">Statut de mes demandes</h2>
          {mes.length + mesDecl.length === 0 ? <p className="vide">Vous n&apos;avez fait aucune demande ni déclaration pour l&apos;instant.</p> : (
            <ul className="liste-simple">
              {mes.map((x) => (
                <li key={`d${x.d.id}`}>
                  <div>
                    <strong>{libelle(x.d.type)}</strong> <span className={`badge ${COULEUR_STATUT_DEMANDE[x.d.statut as StatutDemande]}`}>{LIBELLE_STATUT_DEMANDE[x.d.statut as StatutDemande]}</span> <small>· demande du {jour(x.d.creeLe)}</small>
                    {x.d.commentaire && <p className="sous-titre">Votre message : « {x.d.commentaire} »</p>}
                    {x.d.reponse && <p>Réponse des RH : {x.d.reponse}</p>}
                    {x.d.idDocument && <p><a href={`/api/documents/${x.d.idDocument}`}>Télécharger le document</a></p>}
                  </div>
                  {x.d.statut === "soumise" && <BoutonAnnuler id={x.d.id} />}
                </li>))}
              {mesDecl.map((x) => (
                <li key={`c${x.d.id}`}>
                  <div><strong>{libDecl(x.d.type)}</strong> <span className={`badge ${COUL_DECL[x.d.statut as StatutDecl]}`}>{STATUTS_DECL[x.d.statut as StatutDecl]}</span> <small>· déclaration du {jour(x.d.creeLe)}</small>
                    <p className="sous-titre">{resumeDeclaration(x.d.type, x.d.donnees, false)}</p>
                    {x.d.motif && <p>Réponse des RH : {x.d.motif}</p>}</div>
                  {x.d.statut === "soumise" && <form action={annulerDeclarationAction.bind(null, x.d.id)}><button type="submit" className="secondaire">Annuler</button></form>}
                </li>))}
            </ul>
          )}
        </section>
      )}
      {s.idCollaborateur !== null && (
        <div className="demarches-colonnes">
          <section aria-labelledby="t-nouvelle">
            <h2 id="t-nouvelle">Nouvelle demande RH</h2>
            <FormulaireDemande />
          </section>
          <section aria-labelledby="t-decl">
            <h2 id="t-decl">Déclarer un changement de situation</h2>
            <p className="sous-titre">Nom, RIB, adresse, naissance, mariage… Votre dossier est mis à jour après validation par la RH.</p>
            <FormulaireDeclaration />
          </section>
        </div>
      )}
      {s.role === "RH_ADMIN" && (
        <section aria-label="Demandes à traiter">
          <h2>À traiter ({aTraiter.length})</h2>
          {nbDecl > 0 && <p className="carte"><strong>{nbDecl} déclaration(s) de changement de situation à valider</strong> · <Link href="/demandes/declarations">Valider les déclarations</Link></p>}
          {aTraiter.length === 0 ? <p className="vide">Aucune demande en attente.</p> : (
            <ul className="liste-simple">{aTraiter.map((x) => (
              <li key={x.d.id}>
                <div><strong>{x.prenom} {x.nom}</strong> <small>({x.service})</small> · {libelle(x.d.type)} · <small>le {jour(x.d.creeLe)}</small>{x.d.commentaire && <p>« {x.d.commentaire} »</p>}</div>
                <TraitementDemande id={x.d.id} auto={estType(x.d.type) && TYPES_DEMANDE[x.d.type].auto} />
              </li>))}</ul>
          )}
          {historique.length > 0 && <>
            <h2>Dernières demandes traitées</h2>
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Demandes traitées (défilement horizontal possible)"><table>
              <thead><tr><th>Personne</th><th>Demande</th><th>Statut</th><th>Traitée le</th><th>Réponse</th></tr></thead>
              <tbody>{historique.map((x) => <tr key={x.d.id}><td>{x.prenom} {x.nom}</td><td>{libelle(x.d.type)}</td><td><span className={`badge ${COULEUR_STATUT_DEMANDE[x.d.statut as StatutDemande]}`}>{LIBELLE_STATUT_DEMANDE[x.d.statut as StatutDemande]}</span></td><td>{x.d.traiteLe ? jour(x.d.traiteLe) : "—"}</td><td>{x.d.reponse ?? "—"}</td></tr>)}</tbody></table></div>
          </>}
        </section>
      )}
    </main>
  );
}

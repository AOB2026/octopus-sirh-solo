import Link from "next/link";
import { getDb } from "@/db";
import { compterDeclarations } from "@/lib/declarations-db";
import { exigerSession } from "@/lib/session";
import { fileDemandesAdmin, mesDemandesAdmin } from "@/lib/demandes-admin-db";
import { COULEUR_STATUT_DEMANDE, LIBELLE_STATUT_DEMANDE, TYPES_DEMANDE, estType, type StatutDemande } from "@/lib/demandes-admin";
import { frDate } from "@/lib/gta";
import { BoutonAnnuler, FormulaireDemande, TraitementDemande } from "./formulaires";

export const dynamic = "force-dynamic";
const jour = (d: Date) => frDate(d.toISOString().slice(0, 10));
const libelle = (t: string) => (estType(t) ? TYPES_DEMANDE[t].libelle : t);

export default async function Demandes() {
  const s = await exigerSession();
  const db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const mes = await mesDemandesAdmin(db, a);
  const nbDecl = await compterDeclarations(db, a);
  const file = s.role === "RH_ADMIN" ? (await fileDemandesAdmin(db, a))! : [];
  const aTraiter = file.filter((x) => x.d.statut === "soumise");
  const historique = file.filter((x) => x.d.statut !== "soumise").slice(0, 30);
  return (
    <main>
      <h1>Démarches RH</h1>
      <p className="sous-titre">Demandez une attestation ou adressez une demande aux RH ; suivez ici leur traitement.</p>
      <p className="carte">Un changement de nom, de RIB, d&apos;adresse, une naissance, un mariage ? <Link href="/demandes/declarations">Déclarer un changement de situation</Link>{nbDecl > 0 && <> · <strong>{nbDecl} déclaration(s) à valider</strong></>}</p>
      {s.role === "RH_ADMIN" && (
        <section aria-label="Demandes à traiter">
          <h2>À traiter ({aTraiter.length})</h2>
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
      {s.idCollaborateur !== null && (
        <section aria-label="Mes demandes">
          <h2>Nouvelle demande</h2>
          <FormulaireDemande />
          <h2>Mes demandes</h2>
          {mes.length === 0 ? <p className="vide">Vous n'avez fait aucune demande pour l'instant.</p> : (
            <ul className="liste-simple">{mes.map((x) => (
              <li key={x.d.id}>
                <div>
                  <strong>{libelle(x.d.type)}</strong> <span className={`badge ${COULEUR_STATUT_DEMANDE[x.d.statut as StatutDemande]}`}>{LIBELLE_STATUT_DEMANDE[x.d.statut as StatutDemande]}</span> <small>· le {jour(x.d.creeLe)}</small>
                  {x.d.commentaire && <p className="sous-titre">Votre message : « {x.d.commentaire} »</p>}
                  {x.d.reponse && <p>Réponse des RH : {x.d.reponse}</p>}
                  {x.d.idDocument && <p><a href={`/api/documents/${x.d.idDocument}`}>Télécharger le document</a></p>}
                </div>
                {x.d.statut === "soumise" && <BoutonAnnuler id={x.d.id} />}
              </li>))}</ul>
          )}
        </section>
      )}
    </main>
  );
}

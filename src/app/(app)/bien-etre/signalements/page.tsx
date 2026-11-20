import { inArray } from "drizzle-orm";
import { rpsFichiers } from "@/db/schema";
import { getDb } from "@/db";
import { collaborateurs, utilisateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { TYPES_RPS, QUALITES, STATUTS_RPS, type StatutRps, type TypeRps, type Qualite } from "@/lib/rps";
import { signalementsRh } from "@/lib/rps-db";
import { FormulaireAction } from "@/components/formulaire-action";
import { traiterSignalementAction } from "../../rps-actions";

export const dynamic = "force-dynamic";
const d = (x: Date | string) => new Date(x).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });

/** Signalements RPS reçus (lot 46) : RH uniquement. */
export default async function Signalements() {
  const s = await exigerRole("RH_ADMIN"), db = await getDb();
  const liste = (await signalementsRh(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role })) ?? [];
  const pieces = liste.length ? await db.select({ id: rpsFichiers.id, idS: rpsFichiers.idSignalement, nom: rpsFichiers.nomFichier }).from(rpsFichiers).where(inArray(rpsFichiers.idSignalement, liste.map((x) => x.id))) : [];
  const idsU = [...new Set(liste.flatMap((x) => [x.idAuteur, ...x.suivi.map((y) => y.par)]))];
  const us = idsU.length ? await db.select({ id: utilisateurs.id, email: utilisateurs.email }).from(utilisateurs).where(inArray(utilisateurs.id, idsU)) : [];
  const idsC = liste.map((x) => x.idConcerne).filter((x): x is number => x !== null);
  const cs = idsC.length ? await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, idsC)) : [];
  const mail = (id: number) => us.find((u) => u.id === id)?.email ?? `utilisateur ${id}`;
  const ouverts = liste.filter((x) => x.statut !== "clos").length;
  return (
    <main>
      <h1>Signalements confidentiels (santé au travail)</h1>
      <p className="sous-titre">{ouverts} signalement(s) ouvert(s). Contenu strictement confidentiel : ne pas le transmettre au manager sans l&apos;accord de la personne. Le journal d&apos;activité ne garde que le type et l&apos;état.</p>
      {liste.length === 0 && <p>Aucun signalement.</p>}
      {liste.map((x) => {
        const c = cs.find((y) => y.id === x.idConcerne);
        return (
          <article key={x.id} className="carte signalement-rps" id={`s-${x.id}`}>
            <h2>{TYPES_RPS[x.type as TypeRps]} <span className={`badge statut-${x.statut}`}>{STATUTS_RPS[x.statut as StatutRps]}</span></h2>
            <p className="discret">Reçu le {d(x.creeLe)} · de {mail(x.idAuteur)} ({QUALITES[x.qualite as Qualite]}){c ? ` · concerne ${c.prenom} ${c.nom}` : ""}{x.souhaiteEtreRappele ? " · souhaite être recontacté(e)" : ""}</p>
            <blockquote>{x.description}</blockquote>
            {x.personnesMisesEnCause && <p><strong>Mis en cause :</strong> {x.personnesMisesEnCause}</p>}
            {pieces.some((p) => p.idS === x.id) && <p><strong>Pièces jointes :</strong> {pieces.filter((p) => p.idS === x.id).map((p) => <a key={p.id} href={`/api/rps/pieces/${p.id}`} target="_blank" rel="noopener noreferrer" className="lien-pj">{p.nom}</a>)}</p>}
            {x.suivi.length > 0 && <ol className="suivi-rps">{x.suivi.map((y, i) => <li key={i}>{d(y.le)} · {mail(y.par)} · {STATUTS_RPS[y.statut as StatutRps]} : {y.note}</li>)}</ol>}
            <FormulaireAction action={traiterSignalementAction} bouton="Enregistrer le suivi" vider className="formulaire">
              <input type="hidden" name="id" value={x.id} />
              <label>État<select name="statut" defaultValue={x.statut === "recu" ? "pris_en_charge" : x.statut}>{(Object.keys(STATUTS_RPS) as StatutRps[]).map((k) => <option key={k} value={k}>{STATUTS_RPS[k]}</option>)}</select></label>
              <label>Note de suivi<input name="note" required minLength={5} maxLength={2000} /></label>
            </FormulaireAction>
          </article>
        );
      })}
    </main>
  );
}

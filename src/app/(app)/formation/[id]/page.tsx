import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { getFormation, listerInscriptions, valeursFiltres, type Acteur } from "@/lib/formation-db";
import { DOMAINES_PAR_DEFAUT, LIBELLE_INSCRIPTION, statutSession, type StatutInscription } from "@/lib/formation";
import { frDate } from "@/lib/gta";
import { FormulaireFormation, FormulaireSession, Inscription, AnnulerInscription } from "../formulaires";

export const dynamic = "force-dynamic";
const euros = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const COULEUR: Record<StatutInscription, string> = { en_attente_manager: "orange", validee_manager: "orange", confirmee: "vert", refusee: "rouge", annulee: "gris" };

export default async function Fiche({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerSession();
  const { id } = await params;
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const f = Number(id) ? await getFormation(db, Number(id)) : null;
  if (!f) notFound();
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const rh = s.role === "RH_ADMIN";
  const inscriptions = await listerInscriptions(db, a, { idFormation: f.id });
  // Personnes que l'on peut inscrire : le manager sa propre équipe et lui-même ; les RH tout le monde.
  let cibles: { id: number; libelle: string }[] | undefined;
  if (rh || s.role === "MANAGER") {
    const l = await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs)
      .where(and(ne(collaborateurs.statut, "sorti"), rh ? undefined : eq(collaborateurs.idManager, s.idCollaborateur ?? -1))).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
    cibles = l.map((x) => ({ id: x.id, libelle: `${x.nom} ${x.prenom}` }));
    if (!rh && s.idCollaborateur !== null) cibles = [{ id: s.idCollaborateur, libelle: `Moi (${s.prenom} ${s.nom})` }, ...cibles];
  }
  const v = rh ? await valeursFiltres(db) : null;
  const domaines = [...new Set([...DOMAINES_PAR_DEFAUT, ...(v?.domaines ?? [])])];
  const fermee = f.statut === "Annulée" || f.statut === "Terminée";
  return (
    <main>
      <p className="fil"><Link href="/formation">← Catalogue</Link></p>
      <div className="page-entete"><h1>{f.intitule}</h1><span className={`badge ${f.statut === "Annulée" ? "rouge" : f.statut === "Terminée" ? "gris" : f.statut === "En cours" ? "vert" : "bleu"}`}>{f.statut}</span></div>
      <p className="sous-titre">{f.domaine} · {f.typeFormation} · {Number(f.dureeHeures).toLocaleString("fr-FR")} h · {f.organisme}{rh ? ` · ${euros(Number(f.coutUnitaire))} par personne` : ""}</p>
      {f.objectifs && <section className="carte"><h2 style={{ marginTop: 0 }}>Objectifs pédagogiques</h2><p style={{ whiteSpace: "pre-line", color: "var(--texte)" }}>{f.objectifs}</p></section>}

      <h2>Sessions</h2>
      {f.sessions.length === 0 ? <div className="vide">Aucune session planifiée pour le moment.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Dates</th><th>Lieu</th><th>Places</th><th>Statut</th><th>Inscription</th></tr></thead>
          <tbody>
            {f.sessions.map((x) => {
              const etat = statutSession(x.dateDebut, x.dateFin, ref), passee = etat !== "à venir";
              return (
                <tr key={x.id}>
                  <td><strong>{frDate(x.dateDebut)}{x.dateFin !== x.dateDebut ? ` → ${frDate(x.dateFin)}` : ""}</strong></td>
                  <td>{x.lieu ?? "—"}</td>
                  <td>{x.confirmees} / {x.places} confirmée{x.confirmees > 1 ? "s" : ""}{x.enAttente > 0 && <><br /><small style={{ color: "var(--discret)" }}>{x.enAttente} en attente</small></>}</td>
                  <td><span className={`badge ${etat === "à venir" ? "bleu" : etat === "en cours" ? "vert" : "gris"}`}>{etat}</span></td>
                  <td>{passee || fermee ? <span style={{ color: "var(--discret)" }}>—</span> : s.idCollaborateur === null && !rh ? "—" : <Inscription idSession={x.id} cibles={cibles} complet={x.restantes === 0} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}

      {inscriptions.length > 0 && (
        <>
          <h2>{rh ? "Inscriptions" : s.role === "MANAGER" ? "Inscriptions de mon équipe" : "Mes inscriptions"}</h2>
          <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
            <thead><tr><th>Personne</th><th>Session</th><th>Statut</th><th></th></tr></thead>
            <tbody>
              {inscriptions.map((l) => (
                <tr key={l.i.id}>
                  <td>{l.c.prenom} {l.c.nom}<br /><small style={{ color: "var(--discret)" }}>{l.c.service}</small></td>
                  <td>{frDate(l.s.dateDebut)}</td>
                  <td><span className={`badge ${COULEUR[l.i.statut as StatutInscription]}`}>{LIBELLE_INSCRIPTION[l.i.statut as StatutInscription]}</span>{l.i.motif && <><br /><small style={{ color: "var(--discret)" }}>Motif : {l.i.motif}</small></>}</td>
                  <td>{(l.i.statut === "en_attente_manager" || l.i.statut === "validee_manager" || l.i.statut === "confirmee") && l.s.dateDebut >= ref && <AnnulerInscription id={l.i.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}

      {rh && (
        <>
          <h2>Ajouter une session</h2>
          <FormulaireSession idFormation={f.id} />
          <h2>Modifier la formation</h2>
          <FormulaireFormation domaines={domaines} initial={{ id: f.id, intitule: f.intitule, objectifs: f.objectifs ?? "", dureeHeures: String(Number(f.dureeHeures)).replace(".", ","), coutUnitaire: String(Number(f.coutUnitaire)).replace(".", ","), organisme: f.organisme, typeFormation: f.typeFormation, domaine: f.domaine, statut: f.statut }} />
        </>
      )}
    </main>
  );
}

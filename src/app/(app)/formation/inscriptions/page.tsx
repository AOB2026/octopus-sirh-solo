import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { listerInscriptions, type Acteur } from "@/lib/formation-db";
import { LIBELLE_INSCRIPTION, type StatutInscription } from "@/lib/formation";
import { frDate } from "@/lib/gta";
import { OngletsFormation } from "../onglets";
import { DecisionInscription, AnnulerInscription } from "../formulaires";

export const dynamic = "force-dynamic";
const COULEUR: Record<StatutInscription, string> = { en_attente_manager: "orange", validee_manager: "orange", confirmee: "vert", refusee: "rouge", annulee: "gris" };

export default async function Inscriptions({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  const s = await exigerSession();
  const { statut = "" } = await searchParams;
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const a: Acteur = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const toutes = await listerInscriptions(db, a);
  const rh = s.role === "RH_ADMIN";
  const aTraiter = toutes.filter((l) =>
    (l.i.statut === "en_attente_manager" && s.idCollaborateur !== null && l.c.idManager === s.idCollaborateur) ||
    (rh && l.i.statut === "validee_manager" && l.i.idCollaborateur !== s.idCollaborateur));
  const liste = statut ? toutes.filter((l) => l.i.statut === statut) : toutes;
  return (
    <main>
      <div className="page-entete"><h1>Formation</h1></div>
      <OngletsFormation actif="inscriptions" role={s.role} badges={{ inscriptions: aTraiter.length }} />

      {(s.role !== "COLLABORATEUR") && (
        <>
          <h2 style={{ marginTop: 0 }}>À traiter {aTraiter.length > 0 && <span className="badge rouge">{aTraiter.length}</span>}</h2>
          {aTraiter.length === 0 ? <div className="vide">Aucune demande en attente de votre décision.</div> : (
            <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
              <thead><tr><th>Personne</th><th>Formation</th><th>Session</th><th>Étape</th><th>Décision</th></tr></thead>
              <tbody>{aTraiter.map((l) => (
                <tr key={l.i.id}>
                  <td>{l.c.prenom} {l.c.nom}<br /><small style={{ color: "var(--discret)" }}>{l.c.service}</small></td>
                  <td><Link href={`/formation/${l.f.id}`}>{l.f.intitule}</Link><br /><small style={{ color: "var(--discret)" }}>{Number(l.f.dureeHeures)} h · {l.f.domaine}</small></td>
                  <td>{frDate(l.s.dateDebut)}</td>
                  <td>{l.i.statut === "en_attente_manager" ? "Validation du manager" : "Confirmation RH"}</td>
                  <td><DecisionInscription id={l.i.id} etape={l.i.statut === "en_attente_manager" ? "manager" : "rh"} /></td>
                </tr>))}</tbody>
            </table></div>
          )}
        </>
      )}

      <h2>{rh ? "Toutes les inscriptions" : s.role === "MANAGER" ? "Inscriptions de mon équipe et les miennes" : "Mes inscriptions"}</h2>
      <form className="filtres" method="get">
        <select name="statut" defaultValue={statut} aria-label="Statut"><option value="">Tous les statuts</option>{Object.entries(LIBELLE_INSCRIPTION).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button type="submit">Filtrer</button>
      </form>
      {liste.length === 0 ? <div className="vide">Aucune inscription. <Link href="/formation">Parcourir le catalogue</Link>.</div> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau (défilement horizontal possible)"><table>
          <thead><tr><th>Personne</th><th>Formation</th><th>Session</th><th>Statut</th><th></th></tr></thead>
          <tbody>{liste.map((l) => (
            <tr key={l.i.id}>
              <td>{l.c.prenom} {l.c.nom}</td>
              <td><Link href={`/formation/${l.f.id}`}>{l.f.intitule}</Link></td>
              <td>{frDate(l.s.dateDebut)}{l.s.dateFin !== l.s.dateDebut ? ` → ${frDate(l.s.dateFin)}` : ""}</td>
              <td><span className={`badge ${COULEUR[l.i.statut as StatutInscription]}`}>{LIBELLE_INSCRIPTION[l.i.statut as StatutInscription]}</span>{l.i.motif && <><br /><small style={{ color: "var(--discret)" }}>Motif : {l.i.motif}</small></>}</td>
              <td>{["en_attente_manager", "validee_manager", "confirmee"].includes(l.i.statut) && l.s.dateDebut >= ref && <AnnulerInscription id={l.i.id} />}</td>
            </tr>))}</tbody>
        </table></div>
      )}
    </main>
  );
}

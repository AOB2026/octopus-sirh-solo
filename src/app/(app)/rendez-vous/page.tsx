import Link from "next/link";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { mesRdv } from "@/lib/rdv-db";
import { MODALITES, STATUTS_PARTICIPANT, STATUTS_RDV, TYPES_RDV, libelleCreneau } from "@/lib/rdv";

export const dynamic = "force-dynamic";
const COUL: Record<string, string> = { en_attente: "orange", a_valider: "orange", confirme: "vert", annule: "gris", invite: "orange", choisi: "bleu", indisponible: "rouge" };

/** Mes rendez-vous (lot 57). */
export default async function RendezVous() {
  const s = await exigerSession(), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const l = await mesRdv(db, a);
  const aRepondre = l.filter((x) => x.moi?.p.statut === "invite" && x.rdv.statut !== "annule");
  const organises = l.filter((x) => x.estOrganisateur);
  const invites = l.filter((x) => !x.estOrganisateur && !aRepondre.includes(x));
  const ligne = (x: (typeof l)[number]) => {
    const c = x.moi?.p.idCreneau ? x.creneaux.find((k) => k.id === x.moi!.p.idCreneau) : x.rdv.idCreneauRetenu ? x.creneaux.find((k) => k.id === x.rdv.idCreneauRetenu) : null;
    return (
      <li key={x.rdv.id}><div>
        <Link href={`/rendez-vous/${x.rdv.id}`}><strong>{x.rdv.titre}</strong></Link> · {TYPES_RDV[x.rdv.type as keyof typeof TYPES_RDV]} · {MODALITES[x.rdv.modalite as keyof typeof MODALITES]}
        <br /><small>{x.estOrganisateur ? `${x.participants.length} invité(s) : ${x.participants.map((p) => p.prenom).join(", ")}` : `Proposé par ${x.organisateur}`}{c ? ` · ${libelleCreneau(c.debut, c.fin)}` : ""}</small>
      </div><span className={`badge ${COUL[x.moi && !x.estOrganisateur ? x.moi.p.statut : x.rdv.statut]}`}>{x.moi && !x.estOrganisateur && x.rdv.statut !== "annule" ? STATUTS_PARTICIPANT[x.moi.p.statut as keyof typeof STATUTS_PARTICIPANT] : STATUTS_RDV[x.rdv.statut as keyof typeof STATUTS_RDV]}</span></li>
    );
  };
  return (
    <main>
      <div className="page-entete"><h1>Rendez-vous</h1>{s.role !== "COLLABORATEUR" && <Link className="bouton" href="/rendez-vous/nouveau">Proposer un rendez-vous</Link>}</div>
      <p className="sous-titre">Choisissez vos créneaux, suivez vos rendez-vous : une fois validés, ils apparaissent dans votre <Link href="/calendrier">calendrier</Link>.</p>
      <h2>À répondre ({aRepondre.length})</h2>
      {aRepondre.length ? <ul className="liste-simple">{aRepondre.map(ligne)}</ul> : <p className="vide">Aucune proposition en attente.</p>}
      {organises.length > 0 && <><h2>Organisés par moi</h2><ul className="liste-simple">{organises.map(ligne)}</ul></>}
      {invites.length > 0 && <><h2>Mes rendez-vous</h2><ul className="liste-simple">{invites.map(ligne)}</ul></>}
    </main>
  );
}

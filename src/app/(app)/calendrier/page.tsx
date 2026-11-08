import Link from "next/link";
import { and, eq, gte, inArray, lte, ne, or } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs, demandesAbsence } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { porteeCollaborateurs } from "@/lib/droits";
import { getDateReference } from "@/lib/parametres";
import { grilleMois, moisValide, moisVoisin, cleMois, NOMS_MOIS } from "@/lib/calendrier";
import { ajouterJours, frDate } from "@/lib/gta";

export const dynamic = "force-dynamic";
const MAX_PAR_JOUR = 3;

export default async function Calendrier({ searchParams }: { searchParams: Promise<{ mois?: string; service?: string }> }) {
  const s = await exigerSession();
  const { mois: m, service = "" } = await searchParams;
  const db = await getDb();
  const ref = await getDateReference(db);
  const { annee, mois } = moisValide(m, ref.date);
  const semaines = grilleMois(annee, mois);
  const debut = semaines[0][0].iso, fin = semaines[semaines.length - 1][6].iso;
  const rh = s.role === "RH_ADMIN";

  const equipe = await db.select({ id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService })
    .from(collaborateurs).where(and(porteeCollaborateurs(s), ne(collaborateurs.statut, "sorti"), service ? eq(collaborateurs.codeService, service) : undefined));
  const ids = equipe.map((e) => e.id), parId = new Map(equipe.map((e) => [e.id, e]));
  const demandes = ids.length === 0 ? [] : await db.select().from(demandesAbsence)
    .where(and(inArray(demandesAbsence.idCollaborateur, ids), or(eq(demandesAbsence.statut, "validee"), eq(demandesAbsence.statut, "soumise")), lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debut)));
  const services = rh ? (await db.selectDistinct({ c: collaborateurs.codeService }).from(collaborateurs)).map((x) => x.c).sort() : [];

  type Evt = { texte: string; classe: string; attente: boolean };
  const parJour = new Map<string, Evt[]>();
  for (const d of demandes) {
    const p = parId.get(d.idCollaborateur); if (!p) continue;
    const type = !rh && d.type === "Maladie" ? "Absence" : d.type;
    const classe = type === "CP" ? "cp" : type === "RTT" ? "rtt" : type === "Maladie" ? "maladie" : "autre";
    for (let j = d.dateDebut < debut ? debut : d.dateDebut; j <= (d.dateFin > fin ? fin : d.dateFin); j = ajouterJours(j, 1)) {
      const l = parJour.get(j) ?? []; l.push({ texte: `${p.prenom} ${p.nom[0]}. · ${type}`, classe, attente: d.statut === "soumise" }); parJour.set(j, l);
    }
  }
  const prec = moisVoisin(annee, mois, -1), suiv = moisVoisin(annee, mois, 1);
  const lien = (x: { annee: number; mois: number }) => `/calendrier?${new URLSearchParams({ mois: cleMois(x.annee, x.mois), ...(service && { service }) })}`;
  const titre = s.role === "COLLABORATEUR" ? "Mon calendrier d'absences" : rh ? "Calendrier des absences" : "Calendrier de mon équipe";
  return (
    <main>
      <div className="page-entete">
        <h1>{titre}</h1>
        <div className="boutons"><Link className="btn secondaire petit" href={lien(prec)} aria-label="Mois précédent">←</Link><strong style={{ minWidth: 150, textAlign: "center", textTransform: "capitalize" }}>{NOMS_MOIS[mois - 1]} {annee}</strong><Link className="btn secondaire petit" href={lien(suiv)} aria-label="Mois suivant">→</Link></div>
      </div>
      <p className="sous-titre">{s.role === "COLLABORATEUR" ? "Vos absences validées et en attente." : `${equipe.length} personne${equipe.length > 1 ? "s" : ""} · absences validées (en plein) et demandes en attente (pointillés).`}</p>
      {rh && (
        <form className="filtres" method="get">
          <input type="hidden" name="mois" value={cleMois(annee, mois)} />
          <select name="service" defaultValue={service} aria-label="Service"><option value="">Tous les services</option>{services.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          <button type="submit">Filtrer</button>
        </form>
      )}
      <div className="tableau-defilant">
        <table className="calendrier">
          <thead><tr>{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((j) => <th key={j}>{j}</th>)}</tr></thead>
          <tbody>
            {semaines.map((sem) => (
              <tr key={sem[0].iso}>
                {sem.map((j) => {
                  const evts = parJour.get(j.iso) ?? [];
                  const visibles = j.weekend ? [] : evts;
                  return (
                    <td key={j.iso} className={[!j.dansMois && "hors-mois", (j.weekend || j.ferie) && "ferie", j.iso === ref.date && "aujourdhui"].filter(Boolean).join(" ")} title={j.ferie ? "Jour férié" : undefined}>
                      <span className="jour-num">{Number(j.iso.slice(8))}{j.ferie && <span className="badge gris" style={{ marginLeft: 4 }}>férié</span>}</span>
                      {visibles.slice(0, MAX_PAR_JOUR).map((e, i) => <span key={i} className={`evt ${e.classe}${e.attente ? " attente" : ""}`} title={`${e.texte}${e.attente ? " (en attente)" : ""}`}>{e.texte}</span>)}
                      {visibles.length > MAX_PAR_JOUR && <span className="plus">+{visibles.length - MAX_PAR_JOUR} autre{visibles.length - MAX_PAR_JOUR > 1 ? "s" : ""}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="legende"><span><i style={{ background: "var(--ok)" }} /> Congés payés</span><span><i style={{ background: "var(--accent)" }} /> RTT</span>{rh && <span><i style={{ background: "var(--erreur)" }} /> Maladie</span>}<span><i style={{ background: "var(--alerte)" }} /> Autre</span><span>Période affichée : {frDate(debut)} → {frDate(fin)}</span></p>
    </main>
  );
}

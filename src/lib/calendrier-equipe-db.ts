import { correspond } from "./organisation";
import { and, eq, gte, inArray, lte, ne, or } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { candidats, collaborateurs, demandesAbsence, entretiensPerf, entretiensRecrutement, formationInscriptions, formationSessions, formations, offres } from "@/db/schema";
import type { Session } from "./session";
import { porteeCollaborateurs } from "./droits";
import { ACTIVES } from "./formation";
import { evenementsRH } from "./evenements-rh";
import { categoriesDemandees, type Categorie, type Evenement } from "./calendrier-equipe";

/**
 * Tous les événements de l'équipe sur la fenêtre [debut, fin], restreints à la portée de l'utilisateur :
 * RH = toute l'entreprise, manager = son équipe et lui-même, collaborateur = lui-même.
 * La nature « maladie » n'est visible que des RH et de l'intéressé.
 */
export async function evenementsEquipe(db: Db, s: Session, debut: string, fin: string, opts: { service?: string; categories?: Categorie[]; etablissement?: string; csp?: string } = {}): Promise<{ evenements: Evenement[]; personnes: number }> {
  const cats = opts.categories ?? categoriesDemandees(undefined);
  const rh = s.role === "RH_ADMIN";
  const equipe0 = await db.select({ id: collaborateurs.idCollaborateur, codeService: collaborateurs.codeService, nom: collaborateurs.nom, prenom: collaborateurs.prenom, typeContrat: collaborateurs.typeContrat, niveauClassification: collaborateurs.niveauClassification, dateEmbauche: collaborateurs.dateEmbauche, dateFinContrat: collaborateurs.dateFinContrat })
    .from(collaborateurs).where(and(porteeCollaborateurs(s), ne(collaborateurs.statut, "sorti"), opts.service ? eq(collaborateurs.codeService, opts.service) : undefined));
  const equipe = equipe0.filter((e) => correspond({ idCollaborateur: e.id, codeService: e.codeService, niveauClassification: e.niveauClassification }, { etablissement: opts.etablissement, csp: opts.csp }));
  const ids = equipe.map((e) => e.id), parId = new Map(equipe.map((e) => [e.id, e]));
  const nom = (id: number) => { const p = parId.get(id); return p ? `${p.prenom} ${p.nom}` : ""; };
  const court = (id: number) => { const p = parId.get(id); return p ? `${p.prenom} ${p.nom[0]}.` : ""; };
  const evts: Evenement[] = [];

  if (ids.length && cats.includes("absence")) {
    const l = await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.idCollaborateur, ids), or(eq(demandesAbsence.statut, "validee"), eq(demandesAbsence.statut, "soumise")), lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debut)));
    for (const d of l) {
      const type = d.type === "Maladie" && !rh && d.idCollaborateur !== s.idCollaborateur ? "Absence" : d.type;
      evts.push({ categorie: "absence", classe: type === "CP" ? "cp" : type === "RTT" ? "rtt" : type === "Maladie" ? "maladie" : "autre", dateDebut: d.dateDebut, dateFin: d.dateFin, texte: `${court(d.idCollaborateur)} · ${type}`, detail: `${nom(d.idCollaborateur)} : ${type}`, attente: d.statut === "soumise", id: d.idCollaborateur, onglet: "conges" });
    }
  }
  if (ids.length && cats.includes("formation")) {
    const l = await db.select({ i: formationInscriptions, sess: formationSessions, f: formations.intitule })
      .from(formationInscriptions).innerJoin(formationSessions, eq(formationSessions.id, formationInscriptions.idSession)).innerJoin(formations, eq(formations.id, formationSessions.idFormation))
      .where(and(inArray(formationInscriptions.idCollaborateur, ids), inArray(formationInscriptions.statut, ACTIVES), lte(formationSessions.dateDebut, fin), gte(formationSessions.dateFin, debut)));
    for (const x of l) evts.push({ categorie: "formation", classe: "formation", dateDebut: x.sess.dateDebut, dateFin: x.sess.dateFin, texte: `${court(x.i.idCollaborateur)} · ${x.f}`, detail: `${nom(x.i.idCollaborateur)} : formation « ${x.f} »${x.sess.lieu ? ` (${x.sess.lieu})` : ""}`, attente: x.i.statut !== "confirmee", id: x.i.idCollaborateur, onglet: "competences" });
  }
  if (ids.length && cats.includes("entretien")) {
    const l = await db.select().from(entretiensPerf).where(and(inArray(entretiensPerf.idCollaborateur, ids), gte(entretiensPerf.dateEntretien, debut), lte(entretiensPerf.dateEntretien, fin)));
    for (const x of l) if (x.dateEntretien) evts.push({ categorie: "entretien", classe: "entretien", dateDebut: x.dateEntretien, dateFin: x.dateEntretien, texte: `${court(x.idCollaborateur)} · entretien`, detail: `${nom(x.idCollaborateur)} : entretien annuel`, attente: x.statut === "brouillon", id: x.idCollaborateur, onglet: "performance" });
  }
  if (cats.includes("evenement_rh")) for (const p of equipe) evts.push(...evenementsRH({ ...p }, debut, fin).map((e) => ({ ...e, id: p.id, onglet: "carriere" })));
  if (cats.includes("recrutement")) {
    const l = await db.select({ e: entretiensRecrutement, prenom: candidats.prenom, nom: candidats.nom, offre: offres.intitule, mgr: offres.idManager })
      .from(entretiensRecrutement).innerJoin(candidats, eq(candidats.id, entretiensRecrutement.idCandidat)).innerJoin(offres, eq(offres.id, candidats.idOffre))
      .where(and(eq(entretiensRecrutement.statut, "planifie"), gte(entretiensRecrutement.dateEntretien, debut), lte(entretiensRecrutement.dateEntretien, fin)));
    for (const x of l) {
      const concerne = rh || x.mgr === s.idCollaborateur || x.e.idInterviewer === s.idCollaborateur;
      if (!concerne) continue;
      evts.push({ categorie: "recrutement", classe: "recrutement", dateDebut: x.e.dateEntretien, dateFin: x.e.dateEntretien, heure: x.e.heure, texte: `${x.e.heure} · ${x.prenom} ${x.nom[0]}.`, detail: `${x.e.heure} : entretien de recrutement de ${x.prenom} ${x.nom} (${x.offre})${x.e.lieu ? `, ${x.e.lieu}` : ""}`, attente: false });
    }
  }
  return { evenements: evts, personnes: equipe.length };
}

import { and, asc, count, desc, eq, inArray, like, sql } from "drizzle-orm";
import type { Db } from "../db/connect";
import { evenements, passagesRobot, reglages, tickets, utilisateurs } from "../db/schema";
import {
  ACTIONS_AVEC_TEXTE, APRES_ACTION, STATUTS, TYPES, actionsPossibles, apresRobot, echeance, estType, numeroTicket, titreCycle, verifierDonneesCycle,
  type Action, type DonneesCycle, type Mode, type RapportRobot, type Role, type Statut, type TypeTicket,
} from "./tickets";

export type Utilisateur = { id: number; idSirh: number; idCollaborateur: number | null; email: string; prenom: string; nom: string; role: Role; service: string | null };
export type ProfilSirh = { idUtilisateur: number; idCollaborateur: number | null; email: string; role: string; prenom: string; nom: string; service: string | null };
type Echec = { ok: false; erreur: string };
const echec = (erreur: string): Echec => ({ ok: false, erreur });
const versU = (u: typeof utilisateurs.$inferSelect): Utilisateur => ({ id: u.id, idSirh: u.idSirh, idCollaborateur: u.idCollaborateur, email: u.email, prenom: u.prenom, nom: u.nom, role: u.role as Role, service: u.service });
export const aujourdhui = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

/** Crée ou met à jour la fiche locale d'une personne dont le SIRH vient de vérifier l'identité. */
export async function enregistrerConnexion(db: Db, p: ProfilSirh): Promise<Utilisateur> {
  const v = { idCollaborateur: p.idCollaborateur, email: p.email, prenom: p.prenom, nom: p.nom, role: p.role, service: p.service, derniereConnexion: new Date() };
  const [u] = await db.insert(utilisateurs).values({ idSirh: p.idUtilisateur, ...v }).onConflictDoUpdate({ target: utilisateurs.idSirh, set: v }).returning();
  return versU(u);
}
export async function utilisateurParId(db: Db, id: number): Promise<Utilisateur | null> {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.id, id));
  return u ? versU(u) : null;
}

// ───────────── Réglages ─────────────
export type Reglages = { robotActif: boolean; modeCycle: Mode; minutesParChangement: number };
export const REGLAGES_DEFAUT: Reglages = { robotActif: true, modeCycle: "supervise", minutesParChangement: 6 };
export async function getReglages(db: Db): Promise<Reglages> {
  const [r] = await db.select().from(reglages).where(eq(reglages.cle, "robot"));
  return { ...REGLAGES_DEFAUT, ...((r?.valeur as Partial<Reglages>) ?? {}) };
}
export async function setReglages(db: Db, u: Utilisateur, r: Reglages): Promise<{ ok: true } | Echec> {
  if (u.role !== "RH_ADMIN") return echec("Réglage réservé aux RH.");
  if (r.modeCycle !== "supervise" && r.modeCycle !== "automatique") return echec("Mode inconnu.");
  if (!(Number.isFinite(r.minutesParChangement) && r.minutesParChangement >= 1 && r.minutesParChangement <= 120)) return echec("Temps manuel par changement : entre 1 et 120 minutes.");
  const valeur = { robotActif: !!r.robotActif, modeCycle: r.modeCycle, minutesParChangement: Math.round(r.minutesParChangement) };
  await db.insert(reglages).values({ cle: "robot", valeur }).onConflictDoUpdate({ target: reglages.cle, set: { valeur } });
  return { ok: true };
}

// ───────────── Création ─────────────
export type NouvelleDemande = { type: string; titre?: string; description?: string; donneesCycle?: DonneesCycle };

export async function creerTicket(db: Db, u: Utilisateur, d: NouvelleDemande): Promise<{ ok: true; numero: string } | Echec> {
  if (!estType(d.type)) return echec("Type de demande inconnu.");
  const t = TYPES[d.type];
  if (!t.roles.includes(u.role)) return echec("Ce type de demande est réservé aux responsables d'équipe et aux RH.");
  const description = (d.description ?? "").trim().slice(0, 2000);
  let titre = (d.titre ?? "").trim().slice(0, 120), donnees: object = {};
  if (d.type === "cycle_horaire") {
    if (!d.donneesCycle) return echec("Demande incomplète.");
    const e = verifierDonneesCycle(d.donneesCycle);
    if (e) return echec(e);
    donnees = { ...d.donneesCycle, motif: d.donneesCycle.motif.trim().slice(0, 200) };
    titre = titreCycle(d.donneesCycle);
  } else {
    if (!titre) return echec("Donnez un objet à votre demande.");
    if (description.length < 10) return echec("Décrivez votre demande en quelques mots (10 caractères au moins).");
    if (/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,}/i.test(description + " " + titre)) return echec("Ne saisissez pas d'IBAN dans une demande : un gestionnaire vous recontactera pour le recueillir de façon sûre.");
  }
  const jour = aujourdhui(), annee = Number(jour.slice(0, 4));
  for (let essai = 0; essai < 5; essai++) {
    const [{ n }] = await db.select({ n: count() }).from(tickets).where(like(tickets.numero, `GRH-${annee}-%`));
    const numero = numeroTicket(annee, Number(n) + 1 + essai);
    try {
      const [cree] = await db.insert(tickets).values({ numero, type: d.type, titre, description, donnees, idDemandeur: u.id, echeance: echeance(jour, t.delaiJours) }).returning({ id: tickets.id });
      await db.insert(evenements).values({ idTicket: cree.id, auteur: "utilisateur", idUtilisateur: u.id, type: "creation", message: "Demande créée." });
      return { ok: true, numero };
    } catch (e) { if (essai === 4) throw e; }
  }
  return echec("Création impossible, réessayez.");
}

// ───────────── Lecture ─────────────
export type TicketLigne = typeof tickets.$inferSelect & { demandeur: string; traitant: string | null };
const nomDe = (u: { prenom: string; nom: string; email: string } | null) => (u ? `${u.prenom} ${u.nom}`.trim() || u.email : null);

export async function listerTickets(db: Db, u: Utilisateur, f: { statut?: string; type?: string; ouverts?: boolean } = {}): Promise<TicketLigne[]> {
  const cond = [u.role === "RH_ADMIN" ? undefined : eq(tickets.idDemandeur, u.id)];
  if (f.statut && f.statut in STATUTS) cond.push(eq(tickets.statut, f.statut));
  if (f.type && estType(f.type)) cond.push(eq(tickets.type, f.type));
  if (f.ouverts) cond.push(inArray(tickets.statut, Object.entries(STATUTS).filter(([, v]) => v.ouvert).map(([k]) => k)));
  const l = await db.select().from(tickets).where(and(...cond)).orderBy(desc(tickets.id)).limit(300);
  const us = new Map((await db.select().from(utilisateurs)).map((x) => [x.id, x]));
  return l.map((t) => ({ ...t, demandeur: nomDe(us.get(t.idDemandeur) ?? null) ?? "—", traitant: t.idTraitant ? nomDe(us.get(t.idTraitant) ?? null) : null }));
}

export async function lireTicket(db: Db, u: Utilisateur, numero: string) {
  const [t] = await db.select().from(tickets).where(eq(tickets.numero, numero));
  if (!t || (u.role !== "RH_ADMIN" && t.idDemandeur !== u.id)) return null; // hors périmètre = introuvable
  const us = new Map((await db.select().from(utilisateurs)).map((x) => [x.id, x]));
  const fil = (await db.select().from(evenements).where(eq(evenements.idTicket, t.id)).orderBy(asc(evenements.id))).map((e) => ({ ...e, nom: e.auteur === "robot" ? "Robot" : e.auteur === "systeme" ? "Guichet" : nomDe(us.get(e.idUtilisateur ?? -1) ?? null) ?? "—" }));
  const actions = actionsPossibles({ role: u.role, estDemandeur: t.idDemandeur === u.id, type: t.type as TypeTicket, statut: t.statut as Statut });
  return { ticket: { ...t, demandeur: nomDe(us.get(t.idDemandeur) ?? null) ?? "—", traitant: t.idTraitant ? nomDe(us.get(t.idTraitant) ?? null) : null }, fil, actions };
}

// ───────────── Actions humaines ─────────────
export async function agir(db: Db, u: Utilisateur, numero: string, action: Action, opt: { texte?: string; donneesCycle?: DonneesCycle } = {}): Promise<{ ok: true; statut: Statut } | Echec> {
  const [t] = await db.select().from(tickets).where(eq(tickets.numero, numero));
  if (!t || (u.role !== "RH_ADMIN" && t.idDemandeur !== u.id)) return echec("Demande introuvable.");
  const statut = t.statut as Statut, type = t.type as TypeTicket;
  if (!actionsPossibles({ role: u.role, estDemandeur: t.idDemandeur === u.id, type, statut }).includes(action)) return echec("Cette action n'est pas possible dans l'état actuel de la demande.");
  const texte = (opt.texte ?? "").trim().slice(0, 1000);
  if (ACTIONS_AVEC_TEXTE.includes(action) && texte.length < 3) return echec(action === "rejeter" ? "Indiquez le motif du rejet." : "Indiquez la réponse apportée.");
  const maj: Partial<typeof tickets.$inferInsert> = { statut: APRES_ACTION[action], majLe: new Date() };
  let message = "";
  if (action === "corriger") {
    if (type === "cycle_horaire") {
      if (!opt.donneesCycle) return echec("Demande incomplète.");
      const e = verifierDonneesCycle(opt.donneesCycle);
      if (e) return echec(e);
      maj.donnees = { ...opt.donneesCycle, motif: opt.donneesCycle.motif.trim().slice(0, 200) }; maj.titre = titreCycle(opt.donneesCycle);
    }
    maj.tentatives = 0; maj.rapportRobot = null;
    message = "Demande corrigée et renvoyée.";
  } else if (action === "valider") { maj.idTraitant = u.id; maj.tentatives = 0; message = "Demande validée : le robot peut l'exécuter dans le SIRH."; }
  else if (action === "relancer") { maj.tentatives = 0; message = "Robot relancé."; }
  else if (action === "prendre") { maj.idTraitant = u.id; message = "Demande prise en charge."; }
  else if (action === "annuler") { maj.clotureLe = new Date(); message = "Demande annulée par le demandeur."; }
  else if (action === "rejeter") { maj.idTraitant = u.id; maj.reponse = texte; maj.clotureLe = new Date(); message = `Demande rejetée : ${texte}`; }
  else { maj.idTraitant = u.id; maj.reponse = texte; maj.clotureLe = new Date(); maj.traitePar = "humain"; message = action === "clore_manuellement" ? `Traité à la main dans le SIRH : ${texte}` : `Réponse : ${texte}`; }
  // Mise à jour conditionnelle : si l'état a changé entre-temps (robot, autre gestionnaire), rien n'est écrasé.
  const fait = await db.update(tickets).set(maj).where(and(eq(tickets.id, t.id), eq(tickets.statut, statut))).returning({ id: tickets.id });
  if (fait.length === 0) return echec("La demande vient d'être modifiée par quelqu'un d'autre : rechargez la page.");
  await db.insert(evenements).values({ idTicket: t.id, auteur: "utilisateur", idUtilisateur: u.id, type: action, message });
  return { ok: true, statut: APRES_ACTION[action] };
}

export async function commenter(db: Db, u: Utilisateur, numero: string, texte: string): Promise<{ ok: true } | Echec> {
  const [t] = await db.select().from(tickets).where(eq(tickets.numero, numero));
  if (!t || (u.role !== "RH_ADMIN" && t.idDemandeur !== u.id)) return echec("Demande introuvable.");
  const m = texte.trim().slice(0, 1000);
  if (m.length < 2) return echec("Message vide.");
  await db.insert(evenements).values({ idTicket: t.id, auteur: "utilisateur", idUtilisateur: u.id, type: "commentaire", message: m });
  await db.update(tickets).set({ majLe: new Date() }).where(eq(tickets.id, t.id));
  return { ok: true };
}

// ───────────── Robot ─────────────
export type TacheRobot = { numero: string; type: TypeTicket; phase: "controle" | "execution"; donnees: unknown };
/** Tickets que le robot doit traiter : à contrôler (nouveau) ou à exécuter (validés). Vide si le robot est mis en pause. */
export async function tachesRobot(db: Db): Promise<{ actif: boolean; mode: Mode; taches: TacheRobot[] }> {
  const r = await getReglages(db);
  if (!r.robotActif) return { actif: false, mode: r.modeCycle, taches: [] };
  const auto = Object.entries(TYPES).filter(([, v]) => v.automatisable).map(([k]) => k);
  const l = await db.select().from(tickets).where(and(inArray(tickets.type, auto), inArray(tickets.statut, ["nouveau", "a_executer"]))).orderBy(asc(tickets.id)).limit(50);
  return { actif: true, mode: r.modeCycle, taches: l.map((t) => ({ numero: t.numero, type: t.type as TypeTicket, phase: t.statut === "nouveau" ? "controle" : "execution", donnees: t.donnees })) };
}

/** Enregistre le compte rendu du robot et fait avancer le ticket. Un compte rendu qui ne correspond plus à l'état du ticket est ignoré (pas d'effet double). */
export async function enregistrerRapport(db: Db, numero: string, r: RapportRobot): Promise<{ ok: true; statut: Statut; ignore: boolean } | Echec> {
  const [t] = await db.select().from(tickets).where(eq(tickets.numero, numero));
  if (!t) return echec("Ticket inconnu.");
  if (!TYPES[t.type as TypeTicket]?.automatisable) return echec("Ce type de demande n'est pas traité par le robot.");
  if (!["controle", "execution"].includes(r.phase) || !["ok", "refus", "erreur_technique"].includes(r.issue)) return echec("Compte rendu invalide.");
  const mode = (await getReglages(db)).modeCycle;
  const suite = apresRobot(t.statut as Statut, r, mode, t.tentatives);
  if (!suite) return { ok: true, statut: t.statut as Statut, ignore: true };
  const rapport: RapportRobot = { phase: r.phase, issue: r.issue, resume: String(r.resume ?? "").slice(0, 300), details: (r.details ?? []).slice(0, 60).map((x) => String(x).slice(0, 400)), alertes: (r.alertes ?? []).slice(0, 30).map((x) => String(x).slice(0, 400)), dejaTraite: !!r.dejaTraite, date: new Date().toISOString() };
  const maj: Partial<typeof tickets.$inferInsert> = { statut: suite.statut, tentatives: suite.tentatives, rapportRobot: rapport, majLe: new Date() };
  if (suite.statut === "traite") { maj.clotureLe = new Date(); maj.traitePar = "robot"; maj.reponse = rapport.resume; }
  const fait = await db.update(tickets).set(maj).where(and(eq(tickets.id, t.id), eq(tickets.statut, t.statut))).returning({ id: tickets.id });
  if (fait.length === 0) return { ok: true, statut: t.statut as Statut, ignore: true };
  const message = r.issue === "erreur_technique" ? `Le SIRH n'a pas pu être joint (${rapport.resume}). ${suite.statut === "echec" ? "Abandon après plusieurs essais : reprise manuelle nécessaire." : `Nouvel essai au prochain passage (essai ${suite.tentatives}).`}`
    : r.phase === "controle" ? (r.issue === "ok" ? `Contrôle réussi dans le SIRH. ${suite.statut === "a_valider" ? "En attente de la validation d'un gestionnaire RH." : "Mode automatique : exécution sans validation."}` : `Contrôle refusé par le SIRH : la demande est renvoyée au demandeur. ${rapport.resume}`)
      : (r.issue === "ok" ? `Changement appliqué dans le SIRH.${rapport.dejaTraite ? " (déjà enregistré lors d'un passage précédent : aucun doublon)" : ""} ${rapport.resume}` : `Exécution refusée par le SIRH : la demande est renvoyée au demandeur. ${rapport.resume}`);
  await db.insert(evenements).values({ idTicket: t.id, auteur: "robot", type: `robot_${r.phase}`, message: message.trim(), detail: { details: rapport.details, alertes: rapport.alertes, issue: r.issue } });
  return { ok: true, statut: suite.statut, ignore: false };
}

export type BilanPassage = { debut: string; dureeMs: number; vus: number; controles: number; executes: number; refus: number; erreurs: number; message: string | null };
export async function enregistrerPassage(db: Db, b: BilanPassage) {
  // Les passages à vide ne sont pas journalisés un par un : seul le dernier est conservé, pour montrer que le robot tourne.
  if (b.vus === 0 && !b.message) await db.delete(passagesRobot).where(and(eq(passagesRobot.vus, 0), sql`${passagesRobot.message} is null`));
  await db.insert(passagesRobot).values({ debut: new Date(b.debut), dureeMs: Math.round(b.dureeMs), vus: b.vus, controles: b.controles, executes: b.executes, refus: b.refus, erreurs: b.erreurs, message: b.message?.slice(0, 300) ?? null });
}
export async function derniersPassages(db: Db, n = 30) { return db.select().from(passagesRobot).orderBy(desc(passagesRobot.id)).limit(n); }

// ───────────── Indicateurs ─────────────
export async function indicateurs(db: Db, u: Utilisateur) {
  if (u.role !== "RH_ADMIN") return null;
  const l = await db.select().from(tickets);
  const regl = await getReglages(db);
  const parStatut = Object.fromEntries(Object.keys(STATUTS).map((s) => [s, l.filter((t) => t.statut === s).length])) as Record<Statut, number>;
  const clos = l.filter((t) => t.statut === "traite" && t.clotureLe);
  const heures = (t: (typeof l)[number]) => (t.clotureLe!.getTime() - t.creeLe.getTime()) / 3_600_000;
  const moy = (x: (typeof l)) => (x.length ? Math.round((x.reduce((s, t) => s + heures(t), 0) / x.length) * 10) / 10 : null);
  const robot = clos.filter((t) => t.traitePar === "robot");
  const changements = robot.reduce((s, t) => s + ((t.donnees as DonneesCycle).collaborateurs?.length ?? 0), 0);
  const cyclesClos = clos.filter((t) => t.type === "cycle_horaire");
  const jour = aujourdhui();
  return {
    total: l.length, ouverts: l.filter((t) => STATUTS[t.statut as Statut]?.ouvert).length, parStatut,
    enRetard: l.filter((t) => STATUTS[t.statut as Statut]?.ouvert && t.echeance && t.echeance < jour).length,
    delaiMoyenRobotH: moy(robot), delaiMoyenHumainH: moy(clos.filter((t) => t.traitePar !== "robot")),
    traitesRobot: robot.length, changementsRobot: changements, tauxAutomatisation: cyclesClos.length ? Math.round((robot.length / cyclesClos.length) * 100) : null,
    minutesGagnees: changements * regl.minutesParChangement, refusRobot: l.filter((t) => t.type === "cycle_horaire" && (t.rapportRobot as RapportRobot | null)?.issue === "refus").length,
  };
}

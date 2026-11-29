import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { candidats, candidatHistorique, candidatNotes, collaborateurs, entretiensRecrutement, journalAudit, offres, onboardingTaches, utilisateurs } from "@/db/schema";
import { lireDate } from "./import-csv";
import { ajouterJours, frDate } from "./gta";
import { joursEntre } from "./formation";
import { notifier, utilisateursDeCollaborateurs } from "./notifications-db";
import {
  ACTIVES_ETAPES, adequation, CHECKLIST_ACCUEIL, COLONNES, echeanceTache, ETAPES, ETAPES_RH, etapeSuivante, heureValide, LIBELLE_ETAPE, motifOk, RAPPEL_ENTRETIEN_JOURS, validerCandidat, validerOffre,
  type Etape,
} from "./recrutement";

export type Acteur = { idUtilisateur: number; idCollaborateur: number | null; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" };
type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const audit = (db: Db, a: Acteur, action: string, objet: number, detail: Record<string, unknown>) => db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action, objet: String(objet), detail });

const estRH = (a: Acteur) => a.role === "RH_ADMIN";
/** Le manager responsable de l'offre (ou les RH) gère les candidatures de cette offre. */
const gereOffre = (a: Acteur, o: { idManager: number | null }) => estRH(a) || (a.role === "MANAGER" && a.idCollaborateur !== null && o.idManager === a.idCollaborateur);
export const peutAccederRecrutement = (a: Acteur) => a.role !== "COLLABORATEUR";

/* ============================== Offres ============================== */

export type SaisieOffre = { intitule: string; codeService: string; idManager: number | null; typeContrat: string; nbPostes: number; description?: string; competences?: string; idPoste?: number | null; localisation?: string | null; salaireMin?: number | null; salaireMax?: number | null };
const champsLot80 = (d: SaisieOffre) => ({ ...(d.localisation !== undefined ? { localisation: d.localisation?.trim() || null } : {}), ...(d.salaireMin !== undefined ? { salaireMin: d.salaireMin ? String(d.salaireMin) : null } : {}), ...(d.salaireMax !== undefined ? { salaireMax: d.salaireMax ? String(d.salaireMax) : null } : {}) });

export async function listerOffres(db: Db, a: Acteur, f: { statut?: string } = {}) {
  if (!peutAccederRecrutement(a)) return [];
  const cond = [];
  if (f.statut) cond.push(eq(offres.statut, f.statut));
  if (!estRH(a)) cond.push(eq(offres.idManager, a.idCollaborateur ?? -1));
  const lignes = await db.select({ o: offres, manager: { prenom: collaborateurs.prenom, nom: collaborateurs.nom } }).from(offres)
    .leftJoin(collaborateurs, eq(offres.idManager, collaborateurs.idCollaborateur)).where(cond.length ? and(...cond) : undefined).orderBy(desc(offres.creeLe));
  const cs = lignes.length ? await db.select({ idOffre: candidats.idOffre, etape: candidats.etape }).from(candidats).where(inArray(candidats.idOffre, lignes.map((l) => l.o.id))) : [];
  return lignes.map((l) => {
    const mine = cs.filter((c) => c.idOffre === l.o.id);
    return { ...l, nbCandidats: mine.length, nbActifs: mine.filter((c) => (ACTIVES_ETAPES as string[]).includes(c.etape)).length, nbIntegres: mine.filter((c) => c.etape === "integre").length };
  });
}

export async function getOffre(db: Db, a: Acteur, id: number) {
  const [x] = await db.select({ o: offres, manager: { prenom: collaborateurs.prenom, nom: collaborateurs.nom } }).from(offres).leftJoin(collaborateurs, eq(offres.idManager, collaborateurs.idCollaborateur)).where(eq(offres.id, id));
  if (!x || !gereOffre(a, x.o)) return null;
  return x;
}

export async function creerOffre(db: Db, a: Acteur, d: SaisieOffre): Promise<Res<{ id: number }>> {
  if (!estRH(a)) return echec("Seuls les RH peuvent créer une offre.");
  const e = validerOffre(d); if (e) return echec(e);
  const [r] = await db.insert(offres).values({ intitule: d.intitule.trim(), codeService: d.codeService.trim(), idManager: d.idManager, typeContrat: d.typeContrat, nbPostes: d.nbPostes, description: d.description?.trim() || null, competences: d.competences?.trim() || null, idCreateur: a.idUtilisateur, ...champsLot80(d) }).returning({ id: offres.id });
  // Lot 77 : chaque offre pourvoit une position du module Entrée (choisie, ou reliée / créée automatiquement)
  const { lierOffreAPosition, positionLibre } = await import("./donnees-lot77-db");
  if (d.idPoste && (await positionLibre(db, d.idPoste, r.id))) await db.update(offres).set({ idPoste: d.idPoste }).where(eq(offres.id, r.id));
  else await lierOffreAPosition(db, r.id);
  await audit(db, a, "offre_creee", r.id, { intitule: d.intitule });
  return { ok: true, id: r.id };
}

export async function modifierOffre(db: Db, a: Acteur, id: number, d: SaisieOffre): Promise<Res> {
  if (!estRH(a)) return echec("Seuls les RH peuvent modifier une offre.");
  const e = validerOffre(d); if (e) return echec(e);
  const [o] = await db.select().from(offres).where(eq(offres.id, id));
  if (!o) return echec("Offre introuvable.");
  if (o.statut === "Annulée" || o.statut === "Pourvue") return echec("Une offre clôturée ne peut plus être modifiée.");
  await db.update(offres).set({ intitule: d.intitule.trim(), codeService: d.codeService.trim(), idManager: d.idManager, typeContrat: d.typeContrat, nbPostes: d.nbPostes, description: d.description?.trim() || null, competences: d.competences?.trim() || null, ...champsLot80(d) }).where(eq(offres.id, id));
  if (d.idPoste && d.idPoste !== o.idPoste) {
    const { positionLibre } = await import("./donnees-lot77-db");
    if (!(await positionLibre(db, d.idPoste, id))) return echec("Cette position n'est pas à pourvoir ou est déjà reliée à une autre offre.");
    await db.update(offres).set({ idPoste: d.idPoste }).where(eq(offres.id, id));
  }
  await audit(db, a, "offre_modifiee", id, {});
  return { ok: true };
}

export async function changerStatutOffre(db: Db, a: Acteur, id: number, vers: "Publiée" | "Annulée", ref: string): Promise<Res> {
  if (!estRH(a)) return echec("Seuls les RH peuvent publier ou annuler une offre.");
  const [o] = await db.select().from(offres).where(eq(offres.id, id));
  if (!o) return echec("Offre introuvable.");
  if (vers === "Publiée") {
    if (o.statut !== "Brouillon") return echec("Seule une offre en brouillon peut être publiée.");
    if (o.idManager === null) return echec("Rattachez l'offre à un manager responsable avant de la publier.");
    if (!(o.description ?? "").trim()) return echec("Renseignez la description du poste avant de publier l'offre.");
    await db.update(offres).set({ statut: "Publiée", publieeLe: ref }).where(eq(offres.id, id));
    await notifier(db, await utilisateursDeCollaborateurs(db, [o.idManager]), { titre: `Offre publiée : ${o.intitule}`, message: "Vous êtes le manager responsable de ce recrutement.", lien: `/recrutement/offres/${id}` });
  } else {
    if (o.statut === "Annulée" || o.statut === "Pourvue") return echec("Cette offre est déjà clôturée.");
    const [actif] = await db.select({ id: candidats.id }).from(candidats).where(and(eq(candidats.idOffre, id), inArray(candidats.etape, ACTIVES_ETAPES))).limit(1);
    if (actif) return echec("Des candidatures sont encore en cours : refusez-les (avec un motif) avant d'annuler l'offre.");
    await db.update(offres).set({ statut: "Annulée", clotureeLe: ref }).where(eq(offres.id, id));
  }
  await audit(db, a, "offre_statut", id, { vers });
  return { ok: true };
}

/* ============================== Candidats ============================== */

export type SaisieCandidat = { idOffre: number; prenom: string; nom: string; email?: string; telephone?: string; source: string; cvUrl?: string; competences?: string };

export async function ajouterCandidat(db: Db, a: Acteur, d: SaisieCandidat): Promise<Res<{ id: number }>> {
  if (!estRH(a)) return echec("Seuls les RH enregistrent les candidatures.");
  const e = validerCandidat(d); if (e) return echec(e);
  const [o] = await db.select().from(offres).where(eq(offres.id, d.idOffre));
  if (!o) return echec("Offre introuvable.");
  if (o.statut !== "Publiée") return echec("On ne peut ajouter un candidat qu'à une offre publiée.");
  if (d.email?.trim()) {
    const [dbl] = await db.select({ id: candidats.id }).from(candidats).where(and(eq(candidats.idOffre, d.idOffre), sql`lower(${candidats.email}) = ${d.email.trim().toLowerCase()}`)).limit(1);
    if (dbl) return echec("Ce candidat est déjà enregistré sur cette offre (même adresse e-mail).");
  }
  const [r] = await db.insert(candidats).values({ idOffre: d.idOffre, prenom: d.prenom.trim(), nom: d.nom.trim(), email: d.email?.trim() || null, telephone: d.telephone?.trim() || null, source: d.source || "Autre", cvUrl: d.cvUrl?.trim() || null, competences: d.competences?.trim() || null }).returning({ id: candidats.id });
  await db.insert(candidatHistorique).values({ idCandidat: r.id, etapeDe: null, etapeVers: "nouveau", idUtilisateur: a.idUtilisateur });
  await audit(db, a, "candidat_ajoute", r.id, { offre: o.intitule });
  await notifier(db, await utilisateursDeCollaborateurs(db, [o.idManager]), { titre: `Nouvelle candidature : ${d.prenom.trim()} ${d.nom.trim()}`, message: o.intitule, lien: `/recrutement/candidats/${r.id}` });
  return { ok: true, id: r.id };
}

export type CarteCandidat = Awaited<ReturnType<typeof candidatsPipeline>>[number];

/** Candidats visibles de l'acteur (RH : tous ; manager : ceux de ses offres), avec adéquation aux compétences attendues. */
export async function candidatsPipeline(db: Db, a: Acteur, f: { idOffre?: number } = {}) {
  if (!peutAccederRecrutement(a)) return [];
  const cond = [];
  if (f.idOffre) cond.push(eq(candidats.idOffre, f.idOffre));
  if (!estRH(a)) cond.push(eq(offres.idManager, a.idCollaborateur ?? -1));
  const l = await db.select({ c: candidats, o: { id: offres.id, intitule: offres.intitule, competences: offres.competences, codeService: offres.codeService } }).from(candidats).innerJoin(offres, eq(candidats.idOffre, offres.id))
    .where(cond.length ? and(...cond) : undefined).orderBy(asc(candidats.creeLe));
  return l.map((x) => ({ ...x, adequation: adequation(x.o.competences, x.c.competences) }));
}

export async function getCandidat(db: Db, a: Acteur, id: number) {
  const [x] = await db.select({ c: candidats, o: offres }).from(candidats).innerJoin(offres, eq(candidats.idOffre, offres.id)).where(eq(candidats.id, id));
  if (!x || !gereOffre(a, x.o)) return null;
  const notes = await db.select({ n: candidatNotes, auteur: { prenom: collaborateurs.prenom, nom: collaborateurs.nom, email: utilisateurs.email } }).from(candidatNotes)
    .leftJoin(utilisateurs, eq(candidatNotes.idAuteur, utilisateurs.id)).leftJoin(collaborateurs, eq(utilisateurs.idCollaborateur, collaborateurs.idCollaborateur)).where(eq(candidatNotes.idCandidat, id)).orderBy(desc(candidatNotes.creeLe));
  const historique = await db.select({ h: candidatHistorique, auteur: { prenom: collaborateurs.prenom, nom: collaborateurs.nom } }).from(candidatHistorique)
    .leftJoin(utilisateurs, eq(candidatHistorique.idUtilisateur, utilisateurs.id)).leftJoin(collaborateurs, eq(utilisateurs.idCollaborateur, collaborateurs.idCollaborateur)).where(eq(candidatHistorique.idCandidat, id)).orderBy(asc(candidatHistorique.creeLe), asc(candidatHistorique.id));
  const entretiens = await db.select({ e: entretiensRecrutement, interviewer: { prenom: collaborateurs.prenom, nom: collaborateurs.nom } }).from(entretiensRecrutement)
    .leftJoin(collaborateurs, eq(entretiensRecrutement.idInterviewer, collaborateurs.idCollaborateur)).where(eq(entretiensRecrutement.idCandidat, id)).orderBy(asc(entretiensRecrutement.dateEntretien), asc(entretiensRecrutement.heure));
  const taches = await db.select().from(onboardingTaches).where(eq(onboardingTaches.idCandidat, id)).orderBy(asc(onboardingTaches.id));
  return { c: x.c, o: x.o, adequation: adequation(x.o.competences, x.c.competences), notes, historique, entretiens, taches };
}

export async function modifierCandidat(db: Db, a: Acteur, id: number, d: Pick<SaisieCandidat, "email" | "telephone" | "cvUrl" | "competences" | "source">): Promise<Res> {
  const c = await getCandidat(db, a, id);
  if (!c) return echec("Candidat introuvable.");
  if (!estRH(a)) return echec("Seuls les RH modifient la fiche d'un candidat.");
  const e = validerCandidat({ prenom: c.c.prenom, nom: c.c.nom, ...d }); if (e) return echec(e);
  await db.update(candidats).set({ email: d.email?.trim() || null, telephone: d.telephone?.trim() || null, cvUrl: d.cvUrl?.trim() || null, competences: d.competences?.trim() || null, source: d.source || c.c.source, majLe: new Date() }).where(eq(candidats.id, id));
  return { ok: true };
}

export async function ajouterNote(db: Db, a: Acteur, idCandidat: number, texte: string): Promise<Res> {
  const c = await getCandidat(db, a, idCandidat);
  if (!c) return echec("Candidat introuvable.");
  if (texte.trim().length < 3) return echec("La note est trop courte.");
  if (texte.length > 2000) return echec("La note est limitée à 2 000 caractères.");
  await db.insert(candidatNotes).values({ idCandidat, idAuteur: a.idUtilisateur, texte: texte.trim() });
  return { ok: true };
}

async function historiser(db: Db, a: Acteur, c: { id: number; etape: string }, vers: Etape, motif?: string) {
  await db.insert(candidatHistorique).values({ idCandidat: c.id, etapeDe: c.etape, etapeVers: vers, motif: motif?.trim() || null, idUtilisateur: a.idUtilisateur });
}

/** Déplace un candidat : étape suivante uniquement, ou refus (motif obligatoire) depuis n'importe quelle étape active. */
export async function deplacerCandidat(db: Db, a: Acteur, id: number, vers: Etape, ref: string, opt: { motif?: string; dateIntegration?: string } = {}): Promise<Res> {
  const x = await getCandidat(db, a, id);
  if (!x) return echec("Candidat introuvable.");
  const { c, o } = x;
  if (!(ETAPES as readonly string[]).includes(vers)) return echec("Étape inconnue.");
  const courante = c.etape as Etape;
  if (!(ACTIVES_ETAPES as string[]).includes(courante)) return echec(`Ce dossier est clôturé (${LIBELLE_ETAPE[courante]}).`);
  if (o.statut !== "Publiée") return echec("L'offre n'est plus publiée : le dossier ne peut plus avancer.");

  if (vers === "refuse") {
    if (!motifOk(opt.motif)) return echec("Le motif du refus est obligatoire.");
    await db.update(candidats).set({ etape: "refuse", motifRefus: opt.motif!.trim(), majLe: new Date() }).where(eq(candidats.id, id));
    await db.update(entretiensRecrutement).set({ statut: "annule" }).where(and(eq(entretiensRecrutement.idCandidat, id), eq(entretiensRecrutement.statut, "planifie")));
    await historiser(db, a, c, "refuse", opt.motif);
    await audit(db, a, "candidat_refuse", id, { motif: opt.motif });
    return { ok: true };
  }
  if (vers !== etapeSuivante(courante)) return echec(`Étape impossible : après « ${LIBELLE_ETAPE[courante]} », l'étape suivante est « ${LIBELLE_ETAPE[etapeSuivante(courante)!]} ».`);
  if (ETAPES_RH.includes(vers) && !estRH(a)) return echec("Cette étape est réservée aux RH.");
  if (vers === "entretien_planifie") return echec("Planifiez un entretien pour faire passer le candidat à cette étape.");

  if (vers === "offre_envoyee") {
    const [fait] = await db.select({ id: entretiensRecrutement.id }).from(entretiensRecrutement).where(and(eq(entretiensRecrutement.idCandidat, id), eq(entretiensRecrutement.statut, "realise"))).limit(1);
    if (!fait) return echec("Au moins un entretien doit avoir été réalisé avant d'envoyer une offre.");
  }
  if (vers === "integre") {
    const date = lireDate(opt.dateIntegration ?? "");
    if (!date) return echec("Indiquez la date d'arrivée du candidat.");
    if (date < ref) return echec("La date d'arrivée ne peut pas être dans le passé.");
    const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(candidats).where(and(eq(candidats.idOffre, o.id), eq(candidats.etape, "integre")));
    if (Number(n) >= o.nbPostes) return echec("Tous les postes de cette offre sont déjà pourvus.");
    await db.update(candidats).set({ etape: "integre", dateIntegration: date, majLe: new Date() }).where(eq(candidats.id, id));
    await db.insert(onboardingTaches).values(CHECKLIST_ACCUEIL.map((t) => ({ idCandidat: id, libelle: t.libelle, responsable: t.responsable, echeance: echeanceTache(date, t.delaiJours) })));
    if (Number(n) + 1 >= o.nbPostes) await db.update(offres).set({ statut: "Pourvue", clotureeLe: ref }).where(eq(offres.id, o.id));
    await historiser(db, a, c, "integre");
    await audit(db, a, "candidat_integre", id, { date });
    await notifier(db, await utilisateursDeCollaborateurs(db, [o.idManager]), { titre: `Arrivée à préparer : ${c.prenom} ${c.nom}`, message: `${o.intitule} — le ${frDate(date)}`, lien: `/recrutement/candidats/${id}` });
    return { ok: true };
  }
  await db.update(candidats).set({ etape: vers, majLe: new Date() }).where(eq(candidats.id, id));
  await historiser(db, a, c, vers);
  await audit(db, a, "candidat_etape", id, { vers });
  return { ok: true };
}

/* ============================== Entretiens ============================== */

export async function planifierEntretien(db: Db, a: Acteur, d: { idCandidat: number; idInterviewer: number; dateEntretien: string; heure: string; lieu?: string }, ref: string): Promise<Res<{ id: number }>> {
  const x = await getCandidat(db, a, d.idCandidat);
  if (!x) return echec("Candidat introuvable.");
  const { c, o } = x;
  if (o.statut !== "Publiée") return echec("L'offre n'est plus publiée.");
  if (c.etape !== "preselectionne" && c.etape !== "entretien_planifie") return echec("Le candidat doit être présélectionné avant de planifier un entretien.");
  const date = lireDate(d.dateEntretien);
  if (!date) return echec("Date d'entretien invalide.");
  if (date < ref) return echec("La date d'entretien ne peut pas être dans le passé.");
  if (!heureValide(d.heure)) return echec("Heure invalide (format HH:MM).");
  const [iv] = await db.select({ id: collaborateurs.idCollaborateur, statut: collaborateurs.statut }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idInterviewer));
  if (!iv || iv.statut === "sorti") return echec("Interlocuteur introuvable ou sorti des effectifs.");
  const [conflit] = await db.select({ id: entretiensRecrutement.id }).from(entretiensRecrutement).where(and(eq(entretiensRecrutement.idInterviewer, d.idInterviewer), eq(entretiensRecrutement.dateEntretien, date), eq(entretiensRecrutement.heure, d.heure), eq(entretiensRecrutement.statut, "planifie"))).limit(1);
  if (conflit) return echec("Cet interlocuteur a déjà un entretien à ce créneau.");
  const [r] = await db.insert(entretiensRecrutement).values({ idCandidat: d.idCandidat, idInterviewer: d.idInterviewer, dateEntretien: date, heure: d.heure, lieu: d.lieu?.trim() || null, idPlanificateur: a.idUtilisateur }).returning({ id: entretiensRecrutement.id });
  if (c.etape === "preselectionne") { await db.update(candidats).set({ etape: "entretien_planifie", majLe: new Date() }).where(eq(candidats.id, c.id)); await historiser(db, a, c, "entretien_planifie"); }
  await audit(db, a, "entretien_planifie", r.id, { candidat: c.id, date, heure: d.heure });
  const quoi = `${c.prenom} ${c.nom} — ${o.intitule}, le ${frDate(date)} à ${d.heure}`;
  await notifier(db, await utilisateursDeCollaborateurs(db, [d.idInterviewer, o.idManager]), { titre: "Entretien de recrutement planifié", message: quoi, lien: `/recrutement/candidats/${c.id}` });
  return { ok: true, id: r.id };
}

export async function cloturerEntretien(db: Db, a: Acteur, id: number, statut: "realise" | "annule"): Promise<Res> {
  const [e] = await db.select().from(entretiensRecrutement).where(eq(entretiensRecrutement.id, id));
  if (!e) return echec("Entretien introuvable.");
  const x = await getCandidat(db, a, e.idCandidat);
  if (!x) return echec("Entretien introuvable.");
  if (e.statut !== "planifie") return echec("Cet entretien est déjà clôturé.");
  await db.update(entretiensRecrutement).set({ statut }).where(eq(entretiensRecrutement.id, id));
  if (statut === "annule" && x.c.etape === "entretien_planifie") {
    const [reste] = await db.select({ id: entretiensRecrutement.id }).from(entretiensRecrutement).where(and(eq(entretiensRecrutement.idCandidat, e.idCandidat), inArray(entretiensRecrutement.statut, ["planifie", "realise"]))).limit(1);
    if (!reste) { await db.update(candidats).set({ etape: "preselectionne", majLe: new Date() }).where(eq(candidats.id, e.idCandidat)); await historiser(db, a, x.c, "preselectionne", "Entretien annulé"); }
  }
  await audit(db, a, "entretien_" + statut, id, {});
  return { ok: true };
}

/** Entretiens planifiés dans les 7 prochains jours (périmètre de l'acteur). */
export async function entretiensAVenir(db: Db, a: Acteur, ref: string, jours = RAPPEL_ENTRETIEN_JOURS) {
  if (!peutAccederRecrutement(a)) return [];
  const fin = ajouterJours(ref, jours);
  const cond = [eq(entretiensRecrutement.statut, "planifie"), gte(entretiensRecrutement.dateEntretien, ref), lte(entretiensRecrutement.dateEntretien, fin)];
  if (!estRH(a)) cond.push(eq(offres.idManager, a.idCollaborateur ?? -1));
  return db.select({ e: entretiensRecrutement, c: { id: candidats.id, prenom: candidats.prenom, nom: candidats.nom }, o: { id: offres.id, intitule: offres.intitule }, iv: { prenom: collaborateurs.prenom, nom: collaborateurs.nom } })
    .from(entretiensRecrutement).innerJoin(candidats, eq(entretiensRecrutement.idCandidat, candidats.id)).innerJoin(offres, eq(candidats.idOffre, offres.id))
    .leftJoin(collaborateurs, eq(entretiensRecrutement.idInterviewer, collaborateurs.idCollaborateur)).where(and(...cond)).orderBy(asc(entretiensRecrutement.dateEntretien), asc(entretiensRecrutement.heure));
}

/* ============================== Onboarding ============================== */

export async function basculerTache(db: Db, a: Acteur, idTache: number, fait: boolean, ref: string): Promise<Res> {
  const [t] = await db.select().from(onboardingTaches).where(eq(onboardingTaches.id, idTache));
  if (!t) return echec("Tâche introuvable.");
  const x = await getCandidat(db, a, t.idCandidat);
  if (!x) return echec("Tâche introuvable.");
  await db.update(onboardingTaches).set({ fait, faitLe: fait ? ref : null }).where(eq(onboardingTaches.id, idTache));
  return { ok: true };
}

/* ============================== Statistiques ============================== */

/** Lot 80 : filtres des statistiques (période de candidature, service, contrat, source, offre). */
export type FiltresStats = { du?: string; au?: string; service?: string; contrat?: string; source?: string; offre?: number };

export async function statistiquesRecrutement(db: Db, a: Acteur, ref: string, f: FiltresStats = {}) {
  const offsTous = await listerOffres(db, a);
  const offs = offsTous.filter((l) => (!f.service || l.o.codeService === f.service) && (!f.contrat || l.o.typeContrat === f.contrat) && (!f.offre || l.o.id === f.offre));
  const idsOffres = new Set(offs.map((l) => l.o.id));
  const jourCand = (c: { creeLe: Date }) => c.creeLe.toISOString().slice(0, 10);
  const tous = (await candidatsPipeline(db, a)).filter((c) => idsOffres.has(c.o.id) && (!f.source || c.c.source === f.source) && (!f.du || jourCand(c.c) >= f.du) && (!f.au || jourCand(c.c) <= f.au));
  const par = (cle: (c: (typeof tous)[number]) => string) => { const m = new Map<string, { cle: string; n: number; integres: number }>(); for (const c of tous) { const k = cle(c), r = m.get(k) ?? { cle: k, n: 0, integres: 0 }; r.n++; if (c.c.etape === "integre") r.integres++; m.set(k, r); } return [...m.values()].sort((x, y) => y.n - x.n); };
  const integres = tous.filter((c) => c.c.etape === "integre" && c.c.dateIntegration);
  const pub = new Map(offs.map((l) => [l.o.id, l.o.publieeLe]));
  const delais = integres.map((c) => { const p = pub.get(c.o.id); return p ? Math.max(0, joursEntre(p, c.c.dateIntegration!)) : null; }).filter((x): x is number => x !== null);
  const mois = new Map<string, number>();
  for (const c of integres) { const k = c.c.dateIntegration!.slice(0, 7); mois.set(k, (mois.get(k) ?? 0) + 1); }
  // Entonnoir : nombre de candidats ayant atteint au moins chaque étape (d'après l'historique)
  const ids = tous.map((c) => c.c.id);
  const hist = ids.length ? await db.select({ id: candidatHistorique.idCandidat, vers: candidatHistorique.etapeVers }).from(candidatHistorique).where(inArray(candidatHistorique.idCandidat, ids)) : [];
  const atteint = (e: Etape) => new Set(hist.filter((h) => h.vers === e).map((h) => h.id)).size;
  const entonnoir = (["nouveau", "preselectionne", "entretien_planifie", "offre_envoyee", "integre"] as Etape[]).map((e) => ({ cle: LIBELLE_ETAPE[e], n: e === "nouveau" ? tous.length : atteint(e) }));
  return {
    offresPubliees: offs.filter((l) => l.o.statut === "Publiée").length, offresPourvues: offs.filter((l) => l.o.statut === "Pourvue").length,
    candidats: tous.length, enCours: tous.filter((c) => (ACTIVES_ETAPES as string[]).includes(c.c.etape)).length, integres: integres.length, refuses: tous.filter((c) => c.c.etape === "refuse").length,
    delaiMoyen: delais.length ? Math.round(delais.reduce((s, x) => s + x, 0) / delais.length) : null,
    tauxConversion: tous.length ? Math.round((integres.length / tous.length) * 1000) / 10 : 0,
    sources: par((c) => c.c.source), parOffre: par((c) => c.o.intitule),
    parMois: [...mois.entries()].sort().map(([cle, n]) => ({ cle, n })), entonnoir, ref,
    // Détail par offre (tableau triable)
    detailOffres: offs.map((l) => {
      const mine = tous.filter((c) => c.o.id === l.o.id), integ = mine.filter((c) => c.c.etape === "integre");
      const d = integ.map((c) => (l.o.publieeLe && c.c.dateIntegration ? Math.max(0, joursEntre(l.o.publieeLe, c.c.dateIntegration)) : null)).filter((x): x is number => x !== null);
      return { id: l.o.id, intitule: l.o.intitule, service: l.o.codeService, contrat: l.o.typeContrat, statut: l.o.statut, publieeLe: l.o.publieeLe, candidatures: mine.length,
        enCours: mine.filter((c) => (ACTIVES_ETAPES as string[]).includes(c.c.etape)).length, integres: integ.length, refuses: mine.filter((c) => c.c.etape === "refuse").length,
        taux: mine.length ? Math.round((integ.length / mine.length) * 1000) / 10 : 0, delai: d.length ? Math.round(d.reduce((x, y) => x + y, 0) / d.length) : null };
    }),
    choix: { services: [...new Set(offsTous.map((l) => l.o.codeService))].sort(), contrats: [...new Set(offsTous.map((l) => l.o.typeContrat))].sort(), offres: offsTous.map((l) => ({ id: l.o.id, intitule: l.o.intitule })) },
  };
}

/** Nombre de dossiers « Nouveau » à examiner (badge du menu). */
export async function compterNouveaux(db: Db, a: Acteur): Promise<number> {
  if (!peutAccederRecrutement(a)) return 0;
  return (await candidatsPipeline(db, a)).filter((c) => c.c.etape === "nouveau" && c.o.id).length;
}

export { COLONNES };

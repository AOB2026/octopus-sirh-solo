import { and, asc, count, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, formations, formationSessions, formationInscriptions, habilitations, habilitationObtentions, journalAudit } from "@/db/schema";
import { lireDate } from "./import-csv";
import { frDate } from "./gta";
import { porteeCollaborateurs } from "./droits";
import { notifier, utilisateursDeCollaborateurs, utilisateursRH } from "./notifications-db";
import {
  ACTIVES, ajouterMois, DELAI_ANNULATION_JOURS, ecartsCompetences, estConcerne, etatHabilitation, joursEntre, peutAnnuler, placesRestantes, validerFormation,
  type EtatHabilitation, type StatutInscription,
} from "./formation";

export type Acteur = { idUtilisateur: number; idCollaborateur: number | null; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" };
type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const num = (v: unknown) => Number(v);
const motifOk = (m?: string) => (m ?? "").trim().length >= 3;

/* ============================== Catalogue ============================== */

export type FiltreCatalogue = { q?: string; domaine?: string; type?: string; organisme?: string; dureeMax?: number; statut?: string };

export async function listerCatalogue(db: Db, f: FiltreCatalogue = {}) {
  const motif = f.q?.trim() ? `%${f.q.trim().replace(/[%_]/g, "")}%` : null;
  const where = and(
    motif ? or(ilike(formations.intitule, motif), ilike(formations.objectifs, motif)) : undefined,
    f.domaine ? eq(formations.domaine, f.domaine) : undefined, f.type ? eq(formations.typeFormation, f.type) : undefined,
    f.organisme ? eq(formations.organisme, f.organisme) : undefined, f.statut ? eq(formations.statut, f.statut) : undefined,
    f.dureeMax && f.dureeMax > 0 ? lte(formations.dureeHeures, String(f.dureeMax)) : undefined,
  );
  const lignes = await db.select().from(formations).where(where).orderBy(asc(formations.domaine), asc(formations.intitule));
  const ids = lignes.map((l) => l.id);
  const sessions = ids.length === 0 ? [] : await db.select().from(formationSessions).where(inArray(formationSessions.idFormation, ids)).orderBy(asc(formationSessions.dateDebut));
  return lignes.map((l) => ({ ...l, sessions: sessions.filter((s) => s.idFormation === l.id) }));
}

export async function valeursFiltres(db: Db) {
  const f = await db.select({ domaine: formations.domaine, organisme: formations.organisme }).from(formations);
  const uniq = (x: string[]) => [...new Set(x)].sort((a, b) => a.localeCompare(b, "fr"));
  return { domaines: uniq(f.map((x) => x.domaine)), organismes: uniq(f.map((x) => x.organisme)) };
}

export type SaisieFormation = { intitule: string; objectifs?: string; dureeHeures: number; coutUnitaire: number; organisme: string; typeFormation: string; domaine: string; statut: string };

export async function creerFormation(db: Db, a: Acteur, d: SaisieFormation): Promise<Res<{ id: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH gèrent le catalogue.");
  const e = validerFormation(d); if (e) return echec(e);
  const [r] = await db.insert(formations).values({ intitule: d.intitule.trim(), objectifs: d.objectifs?.trim() || null, dureeHeures: String(d.dureeHeures), coutUnitaire: String(d.coutUnitaire), organisme: d.organisme.trim(), typeFormation: d.typeFormation, domaine: d.domaine.trim(), statut: d.statut }).returning({ id: formations.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "formation_creee", objet: String(r.id), detail: { intitule: d.intitule } });
  return { ok: true, id: r.id };
}

export async function modifierFormation(db: Db, a: Acteur, id: number, d: SaisieFormation): Promise<Res> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH gèrent le catalogue.");
  const e = validerFormation(d); if (e) return echec(e);
  const r = await db.update(formations).set({ intitule: d.intitule.trim(), objectifs: d.objectifs?.trim() || null, dureeHeures: String(d.dureeHeures), coutUnitaire: String(d.coutUnitaire), organisme: d.organisme.trim(), typeFormation: d.typeFormation, domaine: d.domaine.trim(), statut: d.statut }).where(eq(formations.id, id)).returning({ id: formations.id });
  if (r.length === 0) return echec("Formation introuvable.");
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "formation_modifiee", objet: String(id) });
  return { ok: true };
}

export async function creerSession(db: Db, a: Acteur, d: { idFormation: number; dateDebut: string; dateFin: string; lieu?: string; places: number }): Promise<Res<{ id: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH planifient les sessions.");
  const debut = lireDate(d.dateDebut), fin = lireDate(d.dateFin);
  if (!debut || !fin) return echec("Dates invalides.");
  if (fin < debut) return echec("La date de fin précède la date de début.");
  if (!Number.isInteger(d.places) || d.places < 1 || d.places > 500) return echec("Le nombre de places doit être compris entre 1 et 500.");
  const [f] = await db.select({ id: formations.id, statut: formations.statut }).from(formations).where(eq(formations.id, d.idFormation));
  if (!f) return echec("Formation introuvable.");
  if (f.statut === "Annulée") return echec("Cette formation est annulée : réactivez-la avant d'ajouter une session.");
  const [r] = await db.insert(formationSessions).values({ idFormation: d.idFormation, dateDebut: debut, dateFin: fin, lieu: d.lieu?.trim() || null, places: d.places }).returning({ id: formationSessions.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "session_creee", objet: String(r.id), detail: { idFormation: d.idFormation, debut, fin, places: d.places } });
  return { ok: true, id: r.id };
}

export async function getFormation(db: Db, id: number) {
  const [f] = await db.select().from(formations).where(eq(formations.id, id));
  if (!f) return null;
  const sessions = await db.select().from(formationSessions).where(eq(formationSessions.idFormation, id)).orderBy(asc(formationSessions.dateDebut));
  const ids = sessions.map((s) => s.id);
  const compte = ids.length === 0 ? [] : await db.select({ idSession: formationInscriptions.idSession, statut: formationInscriptions.statut, n: count() }).from(formationInscriptions)
    .where(and(inArray(formationInscriptions.idSession, ids), inArray(formationInscriptions.statut, ACTIVES))).groupBy(formationInscriptions.idSession, formationInscriptions.statut);
  return {
    ...f,
    sessions: sessions.map((s) => {
      const confirmees = Number(compte.find((c) => c.idSession === s.id && c.statut === "confirmee")?.n ?? 0);
      const enAttente = compte.filter((c) => c.idSession === s.id && c.statut !== "confirmee").reduce((t, c) => t + Number(c.n), 0);
      return { ...s, confirmees, enAttente, restantes: placesRestantes(s.places, confirmees) };
    }),
  };
}

/* ============================== Inscriptions ============================== */

async function confirmeesDeSession(db: Db, idSession: number): Promise<number> {
  const [r] = await db.select({ n: count() }).from(formationInscriptions).where(and(eq(formationInscriptions.idSession, idSession), eq(formationInscriptions.statut, "confirmee")));
  return Number(r?.n ?? 0);
}

export async function demanderInscription(db: Db, a: Acteur, d: { idSession: number; idCollaborateur: number }, ref: string): Promise<Res<{ id: number; statut: StatutInscription }>> {
  const [s] = await db.select({ s: formationSessions, f: formations }).from(formationSessions).innerJoin(formations, eq(formationSessions.idFormation, formations.id)).where(eq(formationSessions.id, d.idSession));
  if (!s) return echec("Session introuvable.");
  if (s.f.statut === "Annulée" || s.f.statut === "Terminée") return echec(`Cette formation est ${s.f.statut === "Annulée" ? "annulée" : "terminée"} : aucune inscription n'est possible.`);
  if (s.s.dateDebut < ref) return echec("Cette session a déjà commencé : l'inscription n'est plus possible.");
  const [c] = await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, idManager: collaborateurs.idManager, statut: collaborateurs.statut }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idCollaborateur));
  if (!c || c.statut === "sorti") return echec("Collaborateur introuvable ou sorti des effectifs.");
  const pourSoi = a.idCollaborateur === d.idCollaborateur;
  const estSonManager = a.role === "MANAGER" && a.idCollaborateur !== null && c.idManager === a.idCollaborateur;
  if (!pourSoi && !estSonManager && a.role !== "RH_ADMIN") return echec("Vous ne pouvez inscrire que vous-même ou, pour un manager, les membres de votre équipe.");
  const [deja] = await db.select({ id: formationInscriptions.id }).from(formationInscriptions).where(and(eq(formationInscriptions.idSession, d.idSession), eq(formationInscriptions.idCollaborateur, d.idCollaborateur), inArray(formationInscriptions.statut, ACTIVES)));
  if (deja) return echec("Une inscription est déjà en cours pour cette personne sur cette session.");
  if (placesRestantes(s.s.places, await confirmeesDeSession(db, d.idSession)) === 0) return echec("Cette session est complète : aucune place disponible.");

  let statut: StatutInscription = "en_attente_manager";
  if (a.role === "RH_ADMIN" && !pourSoi) statut = "confirmee";            // inscription directe par les RH
  else if (estSonManager && !pourSoi) statut = "validee_manager";          // le manager inscrit son équipier : son accord est donné
  else if (c.idManager === null) statut = "validee_manager";               // pas de manager : la validation passe directement aux RH
  const [r] = await db.insert(formationInscriptions).values({ idSession: d.idSession, idCollaborateur: d.idCollaborateur, statut, idDemandeur: a.idUtilisateur }).returning({ id: formationInscriptions.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "inscription_demandee", objet: String(r.id), detail: { idSession: d.idSession, idCollaborateur: d.idCollaborateur, statut } });

  const nom = `${c.prenom} ${c.nom}`, quoi = `${s.f.intitule} (${frDate(s.s.dateDebut)})`;
  if (statut === "en_attente_manager") await notifier(db, await utilisateursDeCollaborateurs(db, [c.idManager]), { titre: `Demande de formation à valider : ${nom}`, message: quoi, lien: "/formation/inscriptions" });
  else if (statut === "validee_manager") await notifier(db, await utilisateursRH(db), { titre: `Inscription à confirmer : ${nom}`, message: quoi, lien: "/formation/inscriptions" });
  else if (!pourSoi) await notifier(db, await utilisateursDeCollaborateurs(db, [d.idCollaborateur]), { titre: "Vous êtes inscrit(e) à une formation", message: quoi, lien: "/formation/inscriptions" });
  return { ok: true, id: r.id, statut };
}

async function charger(db: Db, id: number) {
  const [x] = await db.select({ i: formationInscriptions, s: formationSessions, f: formations, c: { id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, idManager: collaborateurs.idManager } })
    .from(formationInscriptions).innerJoin(formationSessions, eq(formationInscriptions.idSession, formationSessions.id)).innerJoin(formations, eq(formationSessions.idFormation, formations.id))
    .innerJoin(collaborateurs, eq(formationInscriptions.idCollaborateur, collaborateurs.idCollaborateur)).where(eq(formationInscriptions.id, id));
  return x;
}

/** Étape 1 : le manager de la personne valide ou refuse (motif obligatoire pour un refus). */
export async function deciderManager(db: Db, a: Acteur, id: number, decision: "valider" | "refuser", motif?: string): Promise<Res> {
  const x = await charger(db, id);
  if (!x) return echec("Inscription introuvable.");
  if (x.i.statut !== "en_attente_manager") return echec("Cette demande n'attend plus la décision du manager.");
  if (a.idCollaborateur === null || x.c.idManager !== a.idCollaborateur) return echec("Seul le manager direct de la personne peut valider cette étape.");
  if (decision === "refuser" && !motifOk(motif)) return echec("Un motif est obligatoire pour refuser une demande.");
  const maj = await db.update(formationInscriptions).set({ statut: decision === "valider" ? "validee_manager" : "refusee", motif: decision === "refuser" ? motif!.trim() : null, idDecideur: a.idUtilisateur, majLe: sql`now()` })
    .where(and(eq(formationInscriptions.id, id), eq(formationInscriptions.statut, "en_attente_manager"))).returning({ id: formationInscriptions.id });
  if (maj.length === 0) return echec("Cette demande vient d'être traitée.");
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: decision === "valider" ? "inscription_validee_manager" : "inscription_refusee", objet: String(id), detail: { motif: motif ?? null } });
  const nom = `${x.c.prenom} ${x.c.nom}`, quoi = `${x.f.intitule} (${frDate(x.s.dateDebut)})`;
  if (decision === "valider") await notifier(db, await utilisateursRH(db), { titre: `Inscription à confirmer : ${nom}`, message: quoi, lien: "/formation/inscriptions" });
  else await notifier(db, await utilisateursDeCollaborateurs(db, [x.c.id]), { titre: "Votre demande de formation a été refusée par votre manager", message: `${quoi} — motif : ${motif!.trim()}`, lien: "/formation/inscriptions" });
  return { ok: true };
}

/** Étape 2 : les RH confirment (la place est alors réservée) ou refusent. Les places sont revérifiées au moment de la confirmation. */
export async function deciderRH(db: Db, a: Acteur, id: number, decision: "confirmer" | "refuser", motif?: string): Promise<Res> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH confirment une inscription.");
  const x = await charger(db, id);
  if (!x) return echec("Inscription introuvable.");
  if (x.i.statut !== "validee_manager") return echec(x.i.statut === "en_attente_manager" ? "Le manager n'a pas encore validé cette demande." : "Cette inscription n'attend plus de décision.");
  if (a.idCollaborateur !== null && a.idCollaborateur === x.i.idCollaborateur) return echec("Vous ne pouvez pas confirmer votre propre inscription : un autre responsable RH doit la traiter.");
  if (decision === "refuser" && !motifOk(motif)) return echec("Un motif est obligatoire pour refuser une demande.");
  try {
    await db.transaction(async (tx) => {
      if (decision === "confirmer") {
        const [n] = await tx.select({ n: count() }).from(formationInscriptions).where(and(eq(formationInscriptions.idSession, x.i.idSession), eq(formationInscriptions.statut, "confirmee")));
        if (placesRestantes(x.s.places, Number(n?.n ?? 0)) === 0) throw new ErreurMetier("La session est maintenant complète : impossible de confirmer.");
      }
      const maj = await tx.update(formationInscriptions).set({ statut: decision === "confirmer" ? "confirmee" : "refusee", motif: decision === "refuser" ? motif!.trim() : null, idDecideur: a.idUtilisateur, majLe: sql`now()` })
        .where(and(eq(formationInscriptions.id, id), eq(formationInscriptions.statut, "validee_manager"))).returning({ id: formationInscriptions.id });
      if (maj.length === 0) throw new ErreurMetier("Cette inscription vient d'être traitée.");
    });
  } catch (e) { if (e instanceof ErreurMetier) return echec(e.message); throw e; }
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: decision === "confirmer" ? "inscription_confirmee" : "inscription_refusee", objet: String(id), detail: { motif: motif ?? null } });
  const quoi = `${x.f.intitule} (${frDate(x.s.dateDebut)})`;
  await notifier(db, await utilisateursDeCollaborateurs(db, [x.c.id, null]), { titre: decision === "confirmer" ? "Inscription confirmée" : "Inscription refusée par les RH", message: decision === "confirmer" ? quoi : `${quoi} — motif : ${motif!.trim()}`, lien: "/formation/inscriptions" });
  return { ok: true };
}

class ErreurMetier extends Error {}

/** Annulation avec motif, jusqu'à 7 jours avant le début de la session. */
export async function annulerInscription(db: Db, a: Acteur, id: number, motif: string, ref: string): Promise<Res> {
  const x = await charger(db, id);
  if (!x) return echec("Inscription introuvable.");
  if (!(ACTIVES as string[]).includes(x.i.statut)) return echec("Cette inscription est déjà clôturée.");
  const autorise = a.role === "RH_ADMIN" || a.idCollaborateur === x.i.idCollaborateur || x.i.idDemandeur === a.idUtilisateur || (a.role === "MANAGER" && a.idCollaborateur !== null && x.c.idManager === a.idCollaborateur);
  if (!autorise) return echec("Vous n'avez pas le droit d'annuler cette inscription.");
  if (!motifOk(motif)) return echec("Un motif est obligatoire pour annuler.");
  if (!peutAnnuler(x.s.dateDebut, ref)) return echec(`L'annulation n'est possible que jusqu'à ${DELAI_ANNULATION_JOURS} jours avant la session (début le ${frDate(x.s.dateDebut)}).`);
  await db.update(formationInscriptions).set({ statut: "annulee", motif: motif.trim(), idDecideur: a.idUtilisateur, majLe: sql`now()` }).where(eq(formationInscriptions.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "inscription_annulee", objet: String(id), detail: { motif: motif.trim() } });
  const destinataires = [...(await utilisateursDeCollaborateurs(db, [x.c.id, x.c.idManager])), ...(x.i.statut !== "en_attente_manager" ? await utilisateursRH(db) : [])].filter((u) => u !== a.idUtilisateur);
  await notifier(db, destinataires, { titre: `Inscription annulée : ${x.c.prenom} ${x.c.nom}`, message: `${x.f.intitule} (${frDate(x.s.dateDebut)}) — motif : ${motif.trim()}`, lien: "/formation/inscriptions" });
  return { ok: true };
}

export type LigneInscription = Awaited<ReturnType<typeof listerInscriptions>>[number];

/** Inscriptions visibles : RH toutes ; manager son équipe et lui-même ; collaborateur les siennes. */
export async function listerInscriptions(db: Db, a: Acteur, f: { idSession?: number; idFormation?: number; statut?: string } = {}) {
  const lignes = await db.select({ i: formationInscriptions, s: formationSessions, f: formations, c: { id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService, idManager: collaborateurs.idManager } })
    .from(formationInscriptions).innerJoin(formationSessions, eq(formationInscriptions.idSession, formationSessions.id)).innerJoin(formations, eq(formationSessions.idFormation, formations.id))
    .innerJoin(collaborateurs, eq(formationInscriptions.idCollaborateur, collaborateurs.idCollaborateur))
    .where(and(porteeCollaborateurs(a), f.idSession ? eq(formationInscriptions.idSession, f.idSession) : undefined, f.idFormation ? eq(formations.id, f.idFormation) : undefined, f.statut ? eq(formationInscriptions.statut, f.statut) : undefined))
    .orderBy(desc(formationSessions.dateDebut), asc(collaborateurs.nom));
  return lignes;
}

/* ============================== Historique individuel ============================== */

export async function historiqueFormation(db: Db, a: Acteur, idCollaborateur: number, ref: string) {
  const [ok] = await db.select({ id: collaborateurs.idCollaborateur, competences: collaborateurs.competencesCles }).from(collaborateurs).where(and(eq(collaborateurs.idCollaborateur, idCollaborateur), porteeCollaborateurs(a)));
  if (!ok) return null;
  const lignes = await db.select({ i: formationInscriptions, s: formationSessions, f: formations }).from(formationInscriptions)
    .innerJoin(formationSessions, eq(formationInscriptions.idSession, formationSessions.id)).innerJoin(formations, eq(formationSessions.idFormation, formations.id))
    .where(and(eq(formationInscriptions.idCollaborateur, idCollaborateur), eq(formationInscriptions.statut, "confirmee"))).orderBy(desc(formationSessions.dateDebut));
  const realisees = lignes.filter((l) => l.s.dateFin <= ref);
  const depuis = ajouterMois(ref, -36);
  const heures3ans = realisees.filter((l) => l.s.dateFin >= depuis).reduce((t, l) => t + num(l.f.dureeHeures), 0);
  const ecarts = ecartsCompetences(ok.competences, realisees.map((l) => l.f));
  const enCours = await db.select({ i: formationInscriptions, s: formationSessions, f: formations }).from(formationInscriptions)
    .innerJoin(formationSessions, eq(formationInscriptions.idSession, formationSessions.id)).innerJoin(formations, eq(formationSessions.idFormation, formations.id))
    .where(and(eq(formationInscriptions.idCollaborateur, idCollaborateur), inArray(formationInscriptions.statut, ["en_attente_manager", "validee_manager"])));
  return { realisees, aVenir: lignes.filter((l) => l.s.dateFin > ref), enAttente: enCours, heures3ans, ...ecarts };
}

/* ============================== Habilitations ============================== */

export async function listerHabilitations(db: Db, inclureInactives = false) {
  return db.select().from(habilitations).where(inclureInactives ? undefined : eq(habilitations.actif, true)).orderBy(asc(habilitations.nom));
}

export async function creerHabilitation(db: Db, a: Acteur, d: { nom: string; dureeValiditeMois: number; services?: string; postes?: string }): Promise<Res<{ id: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH paramètrent les habilitations.");
  if (d.nom.trim().length < 2) return echec("Le nom de l'habilitation est obligatoire.");
  if (!Number.isInteger(d.dureeValiditeMois) || d.dureeValiditeMois < 1 || d.dureeValiditeMois > 240) return echec("La durée de validité doit être comprise entre 1 et 240 mois.");
  const nettoyer = (x?: string) => (x ?? "").split(",").map((s) => s.trim()).filter(Boolean).join(",") || null;
  const [r] = await db.insert(habilitations).values({ nom: d.nom.trim(), dureeValiditeMois: d.dureeValiditeMois, services: nettoyer(d.services?.toUpperCase()), postes: nettoyer(d.postes) }).returning({ id: habilitations.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "habilitation_creee", objet: String(r.id), detail: { nom: d.nom } });
  return { ok: true, id: r.id };
}

export async function basculerHabilitation(db: Db, a: Acteur, id: number, actif: boolean): Promise<Res> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH paramètrent les habilitations.");
  const r = await db.update(habilitations).set({ actif }).where(eq(habilitations.id, id)).returning({ id: habilitations.id });
  return r.length ? { ok: true } : echec("Habilitation introuvable.");
}

export type LigneHabilitation = { idHabilitation: number; habilitation: string; idCollaborateur: number; nom: string; prenom: string; service: string; poste: string; dateObtention: string | null; dateExpiration: string | null; etat: EtatHabilitation; jours: number | null };

/** Tableau de bord : une ligne par couple (habilitation, personne concernée) dans le périmètre de l'utilisateur. */
export async function tableauHabilitations(db: Db, a: Acteur, ref: string, f: { service?: string; idHabilitation?: number; etat?: string } = {}): Promise<LigneHabilitation[]> {
  const habs = (await listerHabilitations(db)).filter((h) => !f.idHabilitation || h.id === f.idHabilitation);
  if (habs.length === 0) return [];
  const personnes = await db.select({ id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService, poste: collaborateurs.intitulePoste })
    .from(collaborateurs).where(and(porteeCollaborateurs(a), ne(collaborateurs.statut, "sorti"), f.service ? eq(collaborateurs.codeService, f.service) : undefined));
  const obt = await db.select().from(habilitationObtentions).where(inArray(habilitationObtentions.idHabilitation, habs.map((h) => h.id)));
  const derniere = new Map<string, (typeof obt)[number]>();
  for (const o of obt) { const k = `${o.idHabilitation}:${o.idCollaborateur}`, c = derniere.get(k); if (!c || o.dateExpiration > c.dateExpiration) derniere.set(k, o); }
  const lignes: LigneHabilitation[] = [];
  for (const h of habs) for (const p of personnes) {
    if (!estConcerne(h, { codeService: p.service, intitulePoste: p.poste })) continue;
    const o = derniere.get(`${h.id}:${p.id}`), e = etatHabilitation(o?.dateExpiration ?? null, ref);
    if (f.etat && e.etat !== f.etat) continue;
    lignes.push({ idHabilitation: h.id, habilitation: h.nom, idCollaborateur: p.id, nom: p.nom, prenom: p.prenom, service: p.service, poste: p.poste, dateObtention: o?.dateObtention ?? null, dateExpiration: o?.dateExpiration ?? null, etat: e.etat, jours: e.jours });
  }
  const ordre: Record<EtatHabilitation, number> = { expiree: 0, a_renouveler: 1, manquante: 2, valide: 3 };
  return lignes.sort((x, y) => ordre[x.etat] - ordre[y.etat] || (x.jours ?? 1e9) - (y.jours ?? 1e9) || x.nom.localeCompare(y.nom, "fr"));
}

/** Alertes : habilitations expirées ou qui expirent dans les 90 jours (visibles dès la connexion pour les managers et les RH). */
export async function alertesHabilitations(db: Db, a: Acteur, ref: string) {
  if (a.role === "COLLABORATEUR") return [];
  return (await tableauHabilitations(db, a, ref)).filter((l) => l.etat === "expiree" || l.etat === "a_renouveler");
}

export async function enregistrerObtention(db: Db, a: Acteur, d: { idHabilitation: number; idCollaborateur: number; dateObtention: string }, ref: string): Promise<Res<{ dateExpiration: string }>> {
  const date = lireDate(d.dateObtention);
  if (!date) return echec("Date invalide.");
  if (date > ref) return echec("La date d'obtention ne peut pas être dans le futur.");
  if (date < "1990-01-01") return echec("Date d'obtention trop ancienne.");
  const [h] = await db.select().from(habilitations).where(eq(habilitations.id, d.idHabilitation));
  const [c] = await db.select({ id: collaborateurs.idCollaborateur, service: collaborateurs.codeService, poste: collaborateurs.intitulePoste, idManager: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idCollaborateur));
  if (!h || !c) return echec("Habilitation ou collaborateur introuvable.");
  const droit = a.role === "RH_ADMIN" || (a.role === "MANAGER" && a.idCollaborateur !== null && c.idManager === a.idCollaborateur);
  if (!droit) return echec("Seuls les RH et le manager de la personne peuvent enregistrer une obtention.");
  if (!estConcerne(h, { codeService: c.service, intitulePoste: c.poste })) return echec("Cette personne n'est pas concernée par cette habilitation.");
  const dateExpiration = ajouterMois(date, h.dureeValiditeMois);
  await db.insert(habilitationObtentions).values({ idHabilitation: h.id, idCollaborateur: c.id, dateObtention: date, dateExpiration, idSaisisseur: a.idUtilisateur });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "habilitation_obtenue", objet: String(c.id), detail: { habilitation: h.nom, date, dateExpiration } });
  return { ok: true, dateExpiration };
}

/* ============================== Bilan annuel ============================== */

export type Repartition = { cle: string; n: number; heures: number; budget: number };

export async function bilanFormation(db: Db, a: Acteur, annee: number, ref: string) {
  if (a.role !== "RH_ADMIN") return null;
  const debut = `${annee}-01-01`, fin = `${annee}-12-31`;
  const lignes = await db.select({ f: formations, s: formationSessions, c: { id: collaborateurs.idCollaborateur, service: collaborateurs.codeService, contrat: collaborateurs.typeContrat } })
    .from(formationInscriptions).innerJoin(formationSessions, eq(formationInscriptions.idSession, formationSessions.id)).innerJoin(formations, eq(formationSessions.idFormation, formations.id))
    .innerJoin(collaborateurs, eq(formationInscriptions.idCollaborateur, collaborateurs.idCollaborateur))
    .where(and(eq(formationInscriptions.statut, "confirmee"), gte(formationSessions.dateDebut, debut), lte(formationSessions.dateDebut, fin)));
  const [{ eff }] = await db.select({ eff: count() }).from(collaborateurs).where(ne(collaborateurs.statut, "sorti"));
  const effectif = Number(eff);
  const grouper = (cle: (l: (typeof lignes)[number]) => string): Repartition[] => {
    const m = new Map<string, Repartition>();
    for (const l of lignes) { const k = cle(l), r = m.get(k) ?? { cle: k, n: 0, heures: 0, budget: 0 }; r.n++; r.heures += num(l.f.dureeHeures); r.budget += num(l.f.coutUnitaire); m.set(k, r); }
    return [...m.values()].sort((x, y) => y.n - x.n || x.cle.localeCompare(y.cle, "fr"));
  };
  const heures = lignes.reduce((t, l) => t + num(l.f.dureeHeures), 0), budget = lignes.reduce((t, l) => t + num(l.f.coutUnitaire), 0);
  const ayantSuivi = new Set(lignes.filter((l) => l.s.dateFin <= ref).map((l) => l.c.id)).size;
  const inscrits = new Set(lignes.map((l) => l.c.id)).size;
  return {
    annee, effectif, inscriptions: lignes.length, formations: new Set(lignes.map((l) => l.f.id)).size, heures, budget,
    ayantSuivi, inscrits, tauxAcces: effectif ? (ayantSuivi / effectif) * 100 : 0, tauxInscription: effectif ? (inscrits / effectif) * 100 : 0,
    parDomaine: grouper((l) => l.f.domaine), parService: grouper((l) => l.c.service), parContrat: grouper((l) => l.c.contrat),
  };
}

export async function anneesBilan(db: Db): Promise<number[]> {
  const r = await db.select({ d: formationSessions.dateDebut }).from(formationSessions);
  return [...new Set(r.map((x) => Number(x.d.slice(0, 4))))].sort((x, y) => y - x);
}

export { joursEntre };

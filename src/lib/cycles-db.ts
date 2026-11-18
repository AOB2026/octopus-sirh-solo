import { and, asc, count, desc, eq, inArray, isNull, lte, or, gte } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, cyclesAffectations, cyclesHoraires, journalAudit, paiePeriodes } from "@/db/schema";
import { ajouterJours, frDate } from "./gta";
import { getDateReference } from "./parametres";
import { notifier, utilisateursDeCollaborateurs } from "./notifications-db";
import { CYCLES_DEFAUT, compatibilite, cycleParDefaut, heuresMoyennes, verifierCycle, verifierDateEffet, type DefCycle, type Semaine } from "./cycles";

/** Auteur d'une action : une personne connectée, ou le robot (clé d'accès). */
export type Auteur = { idUtilisateur: number | null; idCollaborateur: number | null; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" | "ROBOT" };
type Echec = { ok: false; erreur: string };
const echec = (erreur: string): Echec => ({ ok: false, erreur });
const peutEcrire = (a: Auteur) => a.role === "RH_ADMIN" || a.role === "ROBOT";

export type CycleLigne = DefCycle & { id: number; actif: boolean; heures: number; affectes: number };
const versDef = (c: typeof cyclesHoraires.$inferSelect): DefCycle => ({ code: c.code, libelle: c.libelle, description: c.description, semaines: c.semaines as Semaine[] });

/** Crée les cycles fournis par défaut s'il n'en existe aucun. Sans effet ensuite. */
export async function assurerCyclesDefaut(db: Db): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(cyclesHoraires);
  if (Number(n) > 0) return 0;
  await db.insert(cyclesHoraires).values(CYCLES_DEFAUT.map((c) => ({ code: c.code, libelle: c.libelle, description: c.description, semaines: c.semaines })));
  return CYCLES_DEFAUT.length;
}
/** Première affectation : chaque salarié sans cycle reçoit le cycle correspondant à son contrat, à sa date d'embauche. Ne touche jamais une affectation existante. */
export async function assurerAffectationsInitiales(db: Db): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(cyclesAffectations);
  if (Number(n) > 0) return 0;
  const cycles = new Map((await db.select().from(cyclesHoraires)).map((c) => [c.code, c.id]));
  const cs = await db.select().from(collaborateurs);
  const valeurs = cs.filter((c) => c.typeContrat !== "Freelance").map((c) => ({ c, id: cycles.get(cycleParDefaut(Number(c.tauxTempsTravail)) ?? "") }))
    .filter((x) => x.id).map((x) => ({ idCollaborateur: x.c.idCollaborateur, idCycle: x.id!, dateDebut: x.c.dateEmbauche, motif: "Cycle initial selon le contrat", origine: "initial" }));
  if (valeurs.length) await db.insert(cyclesAffectations).values(valeurs);
  return valeurs.length;
}

export async function listerCycles(db: Db, opts: { actifsSeulement?: boolean } = {}): Promise<CycleLigne[]> {
  const l = await db.select().from(cyclesHoraires).where(opts.actifsSeulement ? eq(cyclesHoraires.actif, true) : undefined).orderBy(asc(cyclesHoraires.code));
  const nb = await db.select({ id: cyclesAffectations.idCycle, n: count() }).from(cyclesAffectations).where(isNull(cyclesAffectations.dateFin)).groupBy(cyclesAffectations.idCycle);
  const m = new Map(nb.map((x) => [x.id, Number(x.n)]));
  return l.map((c) => ({ ...versDef(c), id: c.id, actif: c.actif, heures: heuresMoyennes(versDef(c)), affectes: m.get(c.id) ?? 0 }));
}

export async function enregistrerCycle(db: Db, a: Auteur, def: DefCycle, idExistant?: number): Promise<{ ok: true; id: number; alertes: string[] } | Echec> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH peuvent définir les cycles horaires.");
  const d: DefCycle = { code: def.code.trim().toUpperCase(), libelle: def.libelle.trim(), description: def.description.trim().slice(0, 300), semaines: def.semaines };
  const v = verifierCycle(d);
  if (v.erreurs.length) return echec(v.erreurs.join(" "));
  const [meme] = await db.select().from(cyclesHoraires).where(eq(cyclesHoraires.code, d.code));
  if (meme && meme.id !== idExistant) return echec(`Le code ${d.code} est déjà utilisé.`);
  if (idExistant) {
    const [c] = await db.select().from(cyclesHoraires).where(eq(cyclesHoraires.id, idExistant));
    if (!c) return echec("Cycle introuvable.");
    const [{ n }] = await db.select({ n: count() }).from(cyclesAffectations).where(eq(cyclesAffectations.idCycle, idExistant));
    if (Number(n) > 0 && (JSON.stringify(c.semaines) !== JSON.stringify(d.semaines) || c.code !== d.code)) return echec("Ce cycle est déjà attribué à des collaborateurs : ses horaires et son code ne peuvent plus changer (l'historique doit rester exact). Créez un nouveau cycle.");
    await db.update(cyclesHoraires).set({ code: d.code, libelle: d.libelle, description: d.description, semaines: d.semaines }).where(eq(cyclesHoraires.id, idExistant));
    await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "cycle_modifie", objet: d.code });
    return { ok: true, id: idExistant, alertes: v.alertes };
  }
  const [cree] = await db.insert(cyclesHoraires).values({ code: d.code, libelle: d.libelle, description: d.description, semaines: d.semaines }).returning({ id: cyclesHoraires.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "cycle_cree", objet: d.code, detail: { heures: heuresMoyennes(d) } });
  return { ok: true, id: cree.id, alertes: v.alertes };
}

export async function activerCycle(db: Db, a: Auteur, id: number, actif: boolean): Promise<{ ok: true } | Echec> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  const [c] = await db.select().from(cyclesHoraires).where(eq(cyclesHoraires.id, id));
  if (!c) return echec("Cycle introuvable.");
  await db.update(cyclesHoraires).set({ actif }).where(eq(cyclesHoraires.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: actif ? "cycle_reactive" : "cycle_desactive", objet: c.code });
  return { ok: true };
}

// ───────────── Lecture des affectations ─────────────
export type AffectationLigne = { id: number; idCollaborateur: number; code: string; libelle: string; heures: number; semaines: Semaine[]; dateDebut: string; dateFin: string | null; motif: string; origine: string; reference: string | null };
const lignesAff = (l: { a: typeof cyclesAffectations.$inferSelect; c: typeof cyclesHoraires.$inferSelect }[]): AffectationLigne[] =>
  l.map(({ a, c }) => ({ id: a.id, idCollaborateur: a.idCollaborateur, code: c.code, libelle: c.libelle, heures: heuresMoyennes(versDef(c)), semaines: c.semaines as Semaine[], dateDebut: a.dateDebut, dateFin: a.dateFin, motif: a.motif, origine: a.origine, reference: a.reference }));

/** Qui peut voir le cycle d'une personne : RH, robot, la personne elle-même, son manager direct. */
export async function peutVoirCycle(db: Db, a: Auteur, idCollaborateur: number): Promise<boolean> {
  if (a.role === "RH_ADMIN" || a.role === "ROBOT" || a.idCollaborateur === idCollaborateur) return true;
  if (a.role !== "MANAGER" || a.idCollaborateur === null) return false;
  const [c] = await db.select({ m: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  return c?.m === a.idCollaborateur;
}
export async function affectationsDe(db: Db, a: Auteur, idCollaborateur: number): Promise<AffectationLigne[]> {
  if (!(await peutVoirCycle(db, a, idCollaborateur))) return [];
  return lignesAff(await db.select({ a: cyclesAffectations, c: cyclesHoraires }).from(cyclesAffectations).innerJoin(cyclesHoraires, eq(cyclesHoraires.id, cyclesAffectations.idCycle))
    .where(eq(cyclesAffectations.idCollaborateur, idCollaborateur)).orderBy(desc(cyclesAffectations.dateDebut)));
}
/** Affectations en vigueur à une date pour un ensemble de personnes. */
export async function cyclesEnVigueur(db: Db, ids: number[], date: string): Promise<Map<number, AffectationLigne>> {
  const m = new Map<number, AffectationLigne>();
  if (!ids.length) return m;
  const l = await db.select({ a: cyclesAffectations, c: cyclesHoraires }).from(cyclesAffectations).innerJoin(cyclesHoraires, eq(cyclesHoraires.id, cyclesAffectations.idCycle))
    .where(and(inArray(cyclesAffectations.idCollaborateur, ids), lte(cyclesAffectations.dateDebut, date), or(isNull(cyclesAffectations.dateFin), gte(cyclesAffectations.dateFin, date))));
  for (const x of lignesAff(l)) m.set(x.idCollaborateur, x);
  return m;
}
/** Changements de cycle enregistrés pour le futur (date de début postérieure à la date donnée). */
export async function cyclesAVenir(db: Db, ids: number[], date: string): Promise<Map<number, AffectationLigne>> {
  const m = new Map<number, AffectationLigne>();
  if (!ids.length) return m;
  const l = await db.select({ a: cyclesAffectations, c: cyclesHoraires }).from(cyclesAffectations).innerJoin(cyclesHoraires, eq(cyclesHoraires.id, cyclesAffectations.idCycle))
    .where(and(inArray(cyclesAffectations.idCollaborateur, ids), gte(cyclesAffectations.dateDebut, ajouterJours(date, 1)))).orderBy(desc(cyclesAffectations.dateDebut));
  for (const x of lignesAff(l)) m.set(x.idCollaborateur, x);
  return m;
}

// ───────────── Affectation (manuelle ou par le robot) ─────────────
export type DemandeAffectation = { ids: number[]; codeCycle: string; dateEffet: string; motif: string; reference?: string | null; simulation?: boolean };
export type ResultatPersonne = { idCollaborateur: number; nom: string; ok: boolean; erreurs: string[]; alertes: string[]; cycleActuel: string | null };
export type ResultatAffectation = {
  ok: boolean;            // vrai si toutes les personnes passent les contrôles
  applique: boolean;      // vrai si le changement a été enregistré
  dejaTraite: boolean;    // vrai si cette référence avait déjà été appliquée (aucun doublon créé)
  erreur: string | null;  // erreur portant sur la demande entière
  cycle: { code: string; libelle: string; heures: number } | null;
  dateEffet: string;
  resultats: ResultatPersonne[];
};

/**
 * Contrôle puis, sauf simulation, applique un changement de cycle pour une ou plusieurs personnes.
 * Tout ou rien : si une seule personne est en erreur, rien n'est enregistré.
 * Avec une référence (numéro de ticket), rejouer la même demande ne crée jamais de doublon.
 */
export async function affecterCycle(db: Db, a: Auteur, d: DemandeAffectation): Promise<ResultatAffectation> {
  const base: ResultatAffectation = { ok: false, applique: false, dejaTraite: false, erreur: null, cycle: null, dateEffet: d.dateEffet, resultats: [] };
  if (!peutEcrire(a)) return { ...base, erreur: "Seuls les RH (ou le robot habilité) peuvent changer un cycle horaire." };
  const ids = [...new Set(d.ids)].filter((x) => Number.isInteger(x));
  if (ids.length === 0) return { ...base, erreur: "Aucun collaborateur indiqué." };
  if (ids.length > 200) return { ...base, erreur: "Trop de collaborateurs dans une seule demande (200 maximum)." };
  const motif = d.motif.trim().slice(0, 200);
  if (!motif) return { ...base, erreur: "Le motif du changement est obligatoire." };
  const reference = d.reference?.trim().slice(0, 60) || null;
  if (a.role === "ROBOT" && !reference) return { ...base, erreur: "Une référence de ticket est obligatoire pour une demande traitée par le robot." };
  const [cy] = await db.select().from(cyclesHoraires).where(eq(cyclesHoraires.code, d.codeCycle.trim().toUpperCase()));
  if (!cy) return { ...base, erreur: `Cycle « ${d.codeCycle} » inconnu dans le SIRH.` };
  const def = versDef(cy);
  const cycle = { code: cy.code, libelle: cy.libelle, heures: heuresMoyennes(def) };
  if (!cy.actif) return { ...base, cycle, erreur: `Le cycle ${cy.code} est désactivé : il ne peut plus être attribué.` };
  const dateRef = (await getDateReference(db)).date;

  const cs = await db.select().from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, ids));
  const parId = new Map(cs.map((c) => [c.idCollaborateur, c]));
  const affs = await db.select({ a: cyclesAffectations, code: cyclesHoraires.code }).from(cyclesAffectations).innerJoin(cyclesHoraires, eq(cyclesHoraires.id, cyclesAffectations.idCycle))
    .where(inArray(cyclesAffectations.idCollaborateur, ids)).orderBy(asc(cyclesAffectations.dateDebut));
  // Idempotence : la référence a-t-elle déjà été appliquée ?
  if (reference) {
    const deja = affs.filter((x) => x.a.reference === reference);
    if (deja.length) {
      const memes = deja.length === ids.length && deja.every((x) => x.a.idCycle === cy.id && x.a.dateDebut === d.dateEffet);
      if (!memes) return { ...base, cycle, erreur: `La référence ${reference} a déjà servi pour un autre changement : une même référence ne peut pas être réutilisée.` };
      return { ...base, ok: true, dejaTraite: true, cycle, resultats: ids.map((id) => { const c = parId.get(id); return { idCollaborateur: id, nom: c ? `${c.prenom} ${c.nom}` : String(id), ok: true, erreurs: [], alertes: [], cycleActuel: cy.code }; }) };
    }
  }
  const [paie] = /^\d{4}-\d{2}-\d{2}$/.test(d.dateEffet) ? await db.select({ id: paiePeriodes.id }).from(paiePeriodes).where(and(eq(paiePeriodes.annee, Number(d.dateEffet.slice(0, 4))), eq(paiePeriodes.mois, Number(d.dateEffet.slice(5, 7))), eq(paiePeriodes.statut, "validee"))) : [];

  const resultats: ResultatPersonne[] = [];
  const plan: { id: number; fermer: number | null }[] = [];
  for (const id of ids) {
    const c = parId.get(id);
    if (!c) { resultats.push({ idCollaborateur: id, nom: `Matricule ${id}`, ok: false, erreurs: ["Collaborateur inconnu dans le SIRH."], alertes: [], cycleActuel: null }); continue; }
    const erreurs: string[] = [], alertes: string[] = [];
    const miens = affs.filter((x) => x.a.idCollaborateur === id);
    const dernier = miens[miens.length - 1] ?? null;
    if (c.statut !== "en_poste") erreurs.push("Ce collaborateur est sorti de l'entreprise.");
    const fin = [c.dateSortie, c.dateFinContrat].filter(Boolean).sort()[0] ?? null;
    const errDate = verifierDateEffet({ dateEffet: d.dateEffet, dateRef, dateEmbauche: c.dateEmbauche, dateFin: fin, parRobot: a.role === "ROBOT" });
    if (errDate) erreurs.push(errDate);
    else {
      const comp = compatibilite(def, { typeContrat: c.typeContrat, tauxTemps: Number(c.tauxTempsTravail), dateNaissance: c.dateNaissance }, d.dateEffet);
      erreurs.push(...comp.erreurs); alertes.push(...comp.alertes);
      const apres = miens.find((x) => x.a.dateDebut > d.dateEffet);
      const meme = miens.find((x) => x.a.dateDebut === d.dateEffet);
      if (apres) erreurs.push(`Un changement ultérieur est déjà enregistré (cycle ${apres.code} à compter du ${frDate(apres.a.dateDebut)}) : il doit être annulé avant d'en insérer un plus ancien.`);
      else if (meme) erreurs.push(`Un changement de cycle est déjà enregistré à cette date (cycle ${meme.code}).`);
      else if (dernier && dernier.a.idCycle === cy.id) erreurs.push(`Déjà affecté au cycle ${cy.code} depuis le ${frDate(dernier.a.dateDebut)} : aucun changement à faire.`);
      if (paie) alertes.push("La paie du mois de la date d'effet est déjà validée : vérifier l'incidence sur les heures payées.");
    }
    resultats.push({ idCollaborateur: id, nom: `${c.prenom} ${c.nom}`, ok: erreurs.length === 0, erreurs, alertes, cycleActuel: dernier?.code ?? null });
    plan.push({ id, fermer: dernier?.a.id ?? null });
  }
  const ok = resultats.every((r) => r.ok);
  if (!ok || d.simulation) return { ...base, ok, cycle, resultats };

  await db.transaction(async (tx) => {
    for (const p of plan) {
      if (p.fermer) await tx.update(cyclesAffectations).set({ dateFin: ajouterJours(d.dateEffet, -1) }).where(eq(cyclesAffectations.id, p.fermer));
      await tx.insert(cyclesAffectations).values({ idCollaborateur: p.id, idCycle: cy.id, dateDebut: d.dateEffet, motif, origine: a.role === "ROBOT" ? "robot" : "manuel", reference, idUtilisateur: a.idUtilisateur });
    }
    await tx.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: a.role === "ROBOT" ? "cycle_affecte_par_robot" : "cycle_affecte", objet: cy.code, detail: { collaborateurs: ids, dateEffet: d.dateEffet, reference, motif } });
  });
  // Information des intéressés et de leurs managers (hors transaction)
  for (const id of ids) {
    const c = parId.get(id)!;
    await notifier(db, await utilisateursDeCollaborateurs(db, [id]), { titre: `Votre cycle horaire change le ${frDate(d.dateEffet)}`, message: `${cy.libelle} (${String(cycle.heures).replace(".", ",")} h par semaine)`, lien: "/cycles" });
    if (c.idManager) await notifier(db, await utilisateursDeCollaborateurs(db, [c.idManager]), { titre: `Cycle horaire de ${c.prenom} ${c.nom} modifié`, message: `${cy.libelle} à compter du ${frDate(d.dateEffet)}`, lien: "/cycles" });
  }
  return { ...base, ok: true, applique: true, cycle, resultats };
}

/** Annule le dernier changement de cycle d'une personne et rouvre le précédent. Réservé aux RH. */
export async function annulerAffectation(db: Db, a: Auteur, idAffectation: number): Promise<{ ok: true } | Echec> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH peuvent annuler un changement de cycle.");
  const [x] = await db.select().from(cyclesAffectations).where(eq(cyclesAffectations.id, idAffectation));
  if (!x) return echec("Affectation introuvable.");
  const toutes = await db.select().from(cyclesAffectations).where(eq(cyclesAffectations.idCollaborateur, x.idCollaborateur)).orderBy(asc(cyclesAffectations.dateDebut));
  if (toutes[toutes.length - 1].id !== x.id) return echec("Seul le changement le plus récent peut être annulé.");
  if (toutes.length === 1) return echec("C'est le cycle initial du collaborateur : il ne peut pas être supprimé, seulement remplacé.");
  const precedent = toutes[toutes.length - 2];
  await db.transaction(async (tx) => {
    await tx.delete(cyclesAffectations).where(eq(cyclesAffectations.id, x.id));
    await tx.update(cyclesAffectations).set({ dateFin: null }).where(eq(cyclesAffectations.id, precedent.id));
    await tx.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "cycle_affectation_annulee", objet: String(x.idCollaborateur), detail: { dateDebut: x.dateDebut, reference: x.reference } });
  });
  return { ok: true };
}

/** Vue d'ensemble pour RH (tous) ou manager (son équipe) : cycle en vigueur et changement à venir. */
export async function tableauCycles(db: Db, a: Auteur, date: string) {
  if (a.role !== "RH_ADMIN" && a.role !== "MANAGER") return [];
  const cs = await db.select().from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"), a.role === "MANAGER" ? eq(collaborateurs.idManager, a.idCollaborateur ?? -1) : undefined)).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  const salaries = cs.filter((c) => c.typeContrat !== "Freelance");
  const ids = salaries.map((c) => c.idCollaborateur);
  const [courants, futurs] = [await cyclesEnVigueur(db, ids, date), await cyclesAVenir(db, ids, date)];
  return salaries.map((c) => ({ id: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, contrat: c.typeContrat, taux: Number(c.tauxTempsTravail), cycle: courants.get(c.idCollaborateur) ?? null, aVenir: futurs.get(c.idCollaborateur) ?? null }));
}

/** Affectations qui chevauchent une période (GTA : un changement de cycle peut survenir en cours de mois). */
export async function affectationsPeriode(db: Db, ids: number[], debut: string, fin: string): Promise<AffectationLigne[]> {
  if (!ids.length) return [];
  return lignesAff(await db.select({ a: cyclesAffectations, c: cyclesHoraires }).from(cyclesAffectations).innerJoin(cyclesHoraires, eq(cyclesHoraires.id, cyclesAffectations.idCycle))
    .where(and(inArray(cyclesAffectations.idCollaborateur, ids), lte(cyclesAffectations.dateDebut, fin), or(isNull(cyclesAffectations.dateFin), gte(cyclesAffectations.dateFin, debut)))));
}

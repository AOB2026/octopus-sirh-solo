import { and, asc, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, gtaBadgeages, gtaJournees, gtaPeriodes, gtaPlanning, gtaVariables, journalAudit, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { ajouterJours, joursFeries } from "./gta";
import { enMinutes, plageDuJour, type Semaine } from "./cycles";
import { affectationsPeriode } from "./cycles-db";
import { reglesValidees } from "./regles-paie-db";
import { calculerJournee, calculerSemaine, lundi, reglesGta, varGta, type AnomalieGta, type PlagePrevue, type ResultatJournee, type ResultatSemaine, type ReglesGta } from "./gta-temps";

/**
 * GTA Distribution : accès aux données (lots 37 à 41). Droits : RH (gestionnaire GTA) sur tous, manager sur son équipe directe,
 * salarié en consultation de ses propres temps. Rien n'est jamais écrasé : corrections = nouvelles versions, annulations = statut.
 */
const echec = (erreur: string) => ({ ok: false as const, erreur });
const N = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export type Portee = "lecture" | "ecriture";
/** RH : tout ; manager : son équipe directe (lecture et écriture) ; salarié : lecture de ses propres temps. */
export async function droitGta(db: Db, a: Acteur, idCollaborateur: number, p: Portee): Promise<boolean> {
  if (a.role === "RH_ADMIN") return true;
  if (a.idCollaborateur === idCollaborateur) return p === "lecture";
  if (a.role !== "MANAGER" || a.idCollaborateur === null) return false;
  const [c] = await db.select({ m: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  return c?.m === a.idCollaborateur;
}
/** Salariés visibles dans la GTA par un acteur (RH : tous les actifs ; manager : son équipe ; salarié : lui-même). */
export async function salariesGta(db: Db, a: Acteur, f: { service?: string; manager?: number; ids?: number[] } = {}) {
  const tous = await db.select().from(collaborateurs).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  return tous.filter((c) => !c.dateSortie || c.dateSortie >= "2000-01-01")
    .filter((c) => a.role === "RH_ADMIN" || (a.role === "MANAGER" && (c.idManager === a.idCollaborateur || c.idCollaborateur === a.idCollaborateur)) || c.idCollaborateur === a.idCollaborateur)
    .filter((c) => c.typeContrat !== "Freelance")
    .filter((c) => (!f.service || c.codeService === f.service) && (!f.manager || c.idManager === f.manager) && (!f.ids || f.ids.includes(c.idCollaborateur)));
}

// ───────────── Périodes GTA ─────────────
const moisDe = (iso: string) => ({ annee: Number(iso.slice(0, 4)), mois: Number(iso.slice(5, 7)) });
export async function periodeCloturee(db: Db, date: string): Promise<boolean> {
  const { annee, mois } = moisDe(date);
  const [p] = await db.select({ s: gtaPeriodes.statut }).from(gtaPeriodes).where(and(eq(gtaPeriodes.annee, annee), eq(gtaPeriodes.mois, mois)));
  return p?.s === "cloturee";
}
async function controleEcriture(db: Db, a: Acteur, idCollaborateur: number, date: string): Promise<string | null> {
  if (!ISO.test(date)) return "Date invalide.";
  if (!(await droitGta(db, a, idCollaborateur, "ecriture"))) return "Vous n'avez pas le droit de modifier les temps de ce salarié.";
  if (await periodeCloturee(db, date)) return "Période GTA clôturée : un administrateur RH doit d'abord la rouvrir (avec motif).";
  const [j] = await db.select({ s: gtaJournees.statut }).from(gtaJournees).where(and(eq(gtaJournees.idCollaborateur, idCollaborateur), eq(gtaJournees.date, date)));
  if (j && (j.s === "valide_manager" || j.s === "valide_gta") && a.role !== "RH_ADMIN") return "Journée déjà validée : seule la RH peut la corriger (la validation sera levée).";
  return null;
}
/** Toute modification d'une journée validée lève la validation (la journée repasse « à valider »). */
async function leverValidation(db: Db, a: Acteur, idCollaborateur: number, date: string) {
  const [j] = await db.select().from(gtaJournees).where(and(eq(gtaJournees.idCollaborateur, idCollaborateur), eq(gtaJournees.date, date)));
  if (j && j.statut !== "a_valider") {
    await db.update(gtaJournees).set({ statut: "a_valider", modifieLe: new Date() }).where(eq(gtaJournees.id, j.id));
    await journal(db, a, "gta_validation_levee", idCollaborateur, date, { avant: j.statut, motif: "Modification après validation" });
  }
}
const journal = (db: Db, a: Acteur, action: string, idCollaborateur: number, date: string, detail: object) =>
  db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action, objet: `gta:${idCollaborateur}:${date}`, detail });

// ───────────── Données d'une période ─────────────
export type DonneesSalarie = {
  c: typeof collaborateurs.$inferSelect; regles: ReglesGta; jours: ResultatJournee[]; semaines: ResultatSemaine[];
  statuts: Map<string, typeof gtaJournees.$inferSelect>; variables: (typeof gtaVariables.$inferSelect)[]; cycle: string | null;
};
/** Planning prévu par salarié et par jour : planning ponctuel actif, sinon horaire du cycle en vigueur. */
export async function planningPrevu(db: Db, ids: number[], debut: string, fin: string): Promise<Map<number, Map<string, { plage: PlagePrevue; cycle: string | null }>>> {
  const out = new Map<number, Map<string, { plage: PlagePrevue; cycle: string | null }>>();
  if (!ids.length) return out;
  const aff = await affectationsPeriode(db, ids, debut, fin);
  const ponctuels = await db.select().from(gtaPlanning).where(and(inArray(gtaPlanning.idCollaborateur, ids), eq(gtaPlanning.statut, "actif"), gte(gtaPlanning.date, debut), lte(gtaPlanning.date, fin)));
  for (const id of ids) {
    const m = new Map<string, { plage: PlagePrevue; cycle: string | null }>();
    for (let d = debut; d <= fin; d = ajouterJours(d, 1)) {
      const pp = ponctuels.find((x) => x.idCollaborateur === id && x.date === d);
      const a = aff.find((x) => x.idCollaborateur === id && x.dateDebut <= d && (!x.dateFin || x.dateFin >= d));
      if (pp) m.set(d, { plage: pp.debut && pp.fin ? { debut: pp.debut, fin: pp.fin, pause: pp.pause, activite: pp.activite, rayon: pp.rayon, source: "planning" } : null, cycle: a ? a.code : null });
      else if (a) { const pl = plageDuJour({ semaines: a.semaines as Semaine[] }, a.dateDebut, d).plage; m.set(d, { plage: pl ? { ...pl, source: "cycle" } : null, cycle: `${a.code} - ${a.libelle}` }); }
      else { const dow = new Date(d + "T00:00:00Z").getUTCDay(); m.set(d, { plage: dow >= 1 && dow <= 5 ? { debut: "09:00", fin: "17:00", pause: 60, source: "cycle" } : null, cycle: null }); }
    }
    out.set(id, m);
  }
  return out;
}

/** Calcule toutes les journées et semaines d'une liste de salariés sur une période (avec la veille pour le repos quotidien). */
export async function calculerTemps(db: Db, ids: number[], debut: string, fin: string, aujourdhui: string, opts: { badgeagesSimules?: Map<number, { date: string; heure: string; sens: "E" | "S" }[]>; planningSimule?: Map<number, Map<string, PlagePrevue>> } = {}): Promise<Map<number, DonneesSalarie>> {
  const out = new Map<number, DonneesSalarie>();
  if (!ids.length) return out;
  // semaines complètes pour le calcul des heures supplémentaires
  const d0 = ajouterJours(lundi(debut), -1), f0 = ajouterJours(lundi(fin), 6);
  const [cs, regles, plan, badges, abs, statuts, vars] = [
    await db.select().from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, ids)),
    await reglesValidees(db),
    await planningPrevu(db, ids, d0, f0),
    await db.select().from(gtaBadgeages).where(and(inArray(gtaBadgeages.idCollaborateur, ids), eq(gtaBadgeages.statut, "actif"), gte(gtaBadgeages.date, d0), lte(gtaBadgeages.date, f0))).orderBy(asc(gtaBadgeages.id)),
    await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.idCollaborateur, ids), eq(demandesAbsence.statut, "validee"), lte(demandesAbsence.dateDebut, f0), gte(demandesAbsence.dateFin, d0))),
    await db.select().from(gtaJournees).where(and(inArray(gtaJournees.idCollaborateur, ids), gte(gtaJournees.date, debut), lte(gtaJournees.date, fin))),
    await db.select().from(gtaVariables).where(and(inArray(gtaVariables.idCollaborateur, ids), ne(gtaVariables.statut, "annule"), gte(gtaVariables.date, debut), lte(gtaVariables.date, fin))).orderBy(asc(gtaVariables.date), asc(gtaVariables.id)),
  ];
  const feries = new Set<string>([...joursFeries(Number(d0.slice(0, 4))), ...joursFeries(Number(f0.slice(0, 4)))]);
  for (const c of cs) {
    const R = reglesGta(regles, fin, c.niveauClassification);
    const jours: ResultatJournee[] = [];
    let veille: number | null = null;
    const p = plan.get(c.idCollaborateur)!;
    for (let d = d0; d <= f0; d = ajouterJours(d, 1)) {
      const sim = opts.badgeagesSimules?.get(c.idCollaborateur);
      const bj = sim && sim.some((x) => x.date === d) ? sim.filter((x) => x.date === d).map((x, i) => ({ id: -i - 1, heure: x.heure, sens: x.sens, origine: "simulation" }))
        : badges.filter((b) => b.idCollaborateur === c.idCollaborateur && b.date === d).map((b) => ({ id: b.id, heure: b.heure, sens: b.sens as "E" | "S", origine: b.origine }));
      const plageSim = opts.planningSimule?.get(c.idCollaborateur)?.get(d);
      const plage = plageSim !== undefined ? plageSim : p.get(d)?.plage ?? null;
      const enDehors = (c.dateEmbauche && d < c.dateEmbauche) || (c.dateSortie && d > c.dateSortie);
      const aj = abs.filter((x) => x.idCollaborateur === c.idCollaborateur && x.dateDebut <= d && x.dateFin >= d).map((x) => ({ type: x.type, demi: x.dateDebut === x.dateFin && N(x.jours) === 0.5 }));
      const r = calculerJournee({ date: d, aujourdhui, plage: enDehors ? null : plage, badgeages: bj, absences: aj, ferie: feries.has(d), derniereSortieVeille: veille, regles: R });
      jours.push(r);
      veille = r.derniereSortie !== null ? r.derniereSortie - 1440 : null;
    }
    // jours[0] est le dimanche précédent (repos quotidien) ; ensuite des semaines complètes du lundi au dimanche
    const semaines: ResultatSemaine[] = [];
    for (let i = 1; i + 7 <= jours.length; i += 7) semaines.push(calculerSemaine(jours.slice(i, i + 7), N(c.tauxTempsTravail), R));
    out.set(c.idCollaborateur, {
      c, regles: R, jours: jours.filter((j) => j.date >= debut && j.date <= fin), semaines,
      statuts: new Map(statuts.filter((s) => s.idCollaborateur === c.idCollaborateur).map((s) => [s.date, s])),
      variables: vars.filter((v) => v.idCollaborateur === c.idCollaborateur), cycle: p.get(fin)?.cycle ?? null,
    });
  }
  return out;
}

// ───────────── Variables de paie d'un mois (calcul + saisies) ─────────────
export type VariablePaieGta = { code: string; quantite: number; origine: "calcul" | "saisie"; detail: string };
/** Heures supplémentaires et complémentaires : semaines rattachées au mois de leur dimanche. Nuit, dimanche, férié : jours du mois. */
export function variablesDuMois(d: DonneesSalarie, annee: number, mois: number): VariablePaieGta[] {
  const cle = `${annee}-${String(mois).padStart(2, "0")}`;
  const out: VariablePaieGta[] = [];
  const add = (code: string, q: number, origine: "calcul" | "saisie", detail: string) => { if (Math.abs(q) > 0.0001) { const x = out.find((v) => v.code === code && v.origine === origine); if (x) { x.quantite = Math.round((x.quantite + q) * 100) / 100; } else out.push({ code, quantite: Math.round(q * 100) / 100, origine, detail }); } };
  for (const s of d.semaines) if (s.fin.slice(0, 7) === cle) {
    add("HS25", s.hs25 / 60, "calcul", "semaines du mois"); add("HS50", s.hs50 / 60, "calcul", "semaines du mois");
    add("HC10", s.hc10 / 60, "calcul", "semaines du mois"); add("HC25", s.hc25 / 60, "calcul", "semaines du mois");
  }
  for (const j of d.jours) if (j.date.slice(0, 7) === cle) for (const v of j.variables) add(v.code, v.quantite, "calcul", "journées du mois");
  for (const v of d.variables) if (v.date.slice(0, 7) === cle && v.statut !== "rejete") add(v.code, N(v.quantite), "saisie", "saisies GTA");
  return out;
}

// ───────────── Badgeages : ajout, correction (nouvelle version), suppression (statut) ─────────────
export type SaisieBadgeage = { idCollaborateur: number; date: string; heure: string; sens: "E" | "S"; terminal?: string; motif: string };
export async function ajouterBadgeage(db: Db, a: Acteur, s: SaisieBadgeage, o: { origine?: string; idTraitement?: string | null } = {}): Promise<Resultat<{ id: number }>> {
  const e = await controleEcriture(db, a, s.idCollaborateur, s.date);
  if (e) return echec(e);
  if (!HHMM.test(s.heure) || (s.sens !== "E" && s.sens !== "S")) return echec("Heure (HH:MM) ou sens invalide.");
  if (s.motif.trim().length < 3 && (o.origine ?? "manuel") === "manuel") return echec("Motif obligatoire pour un badgeage ajouté à la main.");
  const [r] = await db.insert(gtaBadgeages).values({ idCollaborateur: s.idCollaborateur, date: s.date, heure: s.heure, sens: s.sens, terminal: s.terminal ?? "", origine: o.origine ?? "manuel", motif: s.motif.trim() || null, idAuteur: a.idUtilisateur, idTraitement: o.idTraitement ?? null }).returning({ id: gtaBadgeages.id });
  await leverValidation(db, a, s.idCollaborateur, s.date);
  if (!o.idTraitement) await journal(db, a, "gta_badgeage_ajoute", s.idCollaborateur, s.date, { id: r.id, heure: s.heure, sens: s.sens, motif: s.motif });
  return { ok: true, id: r.id };
}
export async function corrigerBadgeage(db: Db, a: Acteur, id: number, n: { heure: string; sens: "E" | "S"; motif: string }): Promise<Resultat<{ id: number }>> {
  const [b] = await db.select().from(gtaBadgeages).where(eq(gtaBadgeages.id, id));
  if (!b || b.statut !== "actif") return echec("Badgeage introuvable ou déjà corrigé.");
  const e = await controleEcriture(db, a, b.idCollaborateur, b.date);
  if (e) return echec(e);
  if (!HHMM.test(n.heure) || (n.sens !== "E" && n.sens !== "S")) return echec("Heure (HH:MM) ou sens invalide.");
  if (n.motif.trim().length < 3) return echec("Motif de correction obligatoire.");
  if (n.heure === b.heure && n.sens === b.sens) return echec("Aucune modification.");
  const maj = await db.update(gtaBadgeages).set({ statut: "remplace" }).where(and(eq(gtaBadgeages.id, id), eq(gtaBadgeages.statut, "actif"))).returning({ id: gtaBadgeages.id });
  if (!maj.length) return echec("Le badgeage a été modifié entre-temps : rechargez la page.");
  const [r] = await db.insert(gtaBadgeages).values({ idCollaborateur: b.idCollaborateur, date: b.date, heure: n.heure, sens: n.sens, terminal: b.terminal, origine: "manuel", idPrecedent: id, motif: n.motif.trim(), idAuteur: a.idUtilisateur }).returning({ id: gtaBadgeages.id });
  await leverValidation(db, a, b.idCollaborateur, b.date);
  await journal(db, a, "gta_badgeage_corrige", b.idCollaborateur, b.date, { avant: `${b.sens} ${b.heure}`, apres: `${n.sens} ${n.heure}`, motif: n.motif, id: r.id, idPrecedent: id });
  return { ok: true, id: r.id };
}
export async function supprimerBadgeage(db: Db, a: Acteur, id: number, motif: string): Promise<Resultat> {
  const [b] = await db.select().from(gtaBadgeages).where(eq(gtaBadgeages.id, id));
  if (!b || b.statut !== "actif") return echec("Badgeage introuvable ou déjà corrigé.");
  const e = await controleEcriture(db, a, b.idCollaborateur, b.date);
  if (e) return echec(e);
  if (motif.trim().length < 3) return echec("Motif de suppression obligatoire.");
  await db.update(gtaBadgeages).set({ statut: "supprime", motif: `${b.motif ? b.motif + " ; " : ""}Supprimé : ${motif.trim()}` }).where(eq(gtaBadgeages.id, id));
  await leverValidation(db, a, b.idCollaborateur, b.date);
  await journal(db, a, "gta_badgeage_supprime", b.idCollaborateur, b.date, { id, avant: `${b.sens} ${b.heure}`, motif });
  return { ok: true };
}

// ───────────── Planning ponctuel ─────────────
export type SaisiePlanning = { idCollaborateur: number; date: string; debut: string | null; fin: string | null; pause: number; activite: string; rayon: string; motif: string };
export async function definirPlanning(db: Db, a: Acteur, s: SaisiePlanning, o: { idTraitement?: string | null; origine?: string } = {}): Promise<Resultat<{ id: number }>> {
  const e = await controleEcriture(db, a, s.idCollaborateur, s.date);
  if (e) return echec(e);
  if ((s.debut === null) !== (s.fin === null)) return echec("Indiquez une heure de début et une heure de fin, ou aucune (repos).");
  if (s.debut && (!HHMM.test(s.debut) || !HHMM.test(s.fin!))) return echec("Heures au format HH:MM.");
  if (s.debut && s.fin) { let d = enMinutes(s.fin) - enMinutes(s.debut); if (d <= 0) d += 1440; if (s.pause < 0 || s.pause >= d) return echec("Pause incohérente avec l'horaire."); }
  const [ex] = await db.select().from(gtaPlanning).where(and(eq(gtaPlanning.idCollaborateur, s.idCollaborateur), eq(gtaPlanning.date, s.date), eq(gtaPlanning.statut, "actif")));
  if (ex) await db.update(gtaPlanning).set({ statut: "remplace" }).where(eq(gtaPlanning.id, ex.id));
  const [r] = await db.insert(gtaPlanning).values({ idCollaborateur: s.idCollaborateur, date: s.date, debut: s.debut, fin: s.fin, pause: s.pause, activite: s.activite.trim(), rayon: s.rayon.trim(), motif: s.motif.trim() || null, idAuteur: a.idUtilisateur, idPrecedent: ex?.id ?? null, idTraitement: o.idTraitement ?? null }).returning({ id: gtaPlanning.id });
  await leverValidation(db, a, s.idCollaborateur, s.date);
  if (!o.idTraitement) await journal(db, a, "gta_planning_modifie", s.idCollaborateur, s.date, { avant: ex ? `${ex.debut ?? "repos"}-${ex.fin ?? ""}` : "cycle", apres: s.debut ? `${s.debut}-${s.fin} (pause ${s.pause})` : "repos", motif: s.motif });
  return { ok: true, id: r.id };
}

// ───────────── Variables ─────────────
export type SaisieVariable = { idCollaborateur: number; date: string; code: string; quantite: number; heureDebut?: string | null; heureFin?: string | null; commentaire: string; justificatif?: string };
export async function saisirVariable(db: Db, a: Acteur, s: SaisieVariable, o: { idTraitement?: string | null; origine?: string } = {}): Promise<Resultat<{ id: number }>> {
  const e = await controleEcriture(db, a, s.idCollaborateur, s.date);
  if (e) return echec(e);
  const def = varGta(s.code);
  if (!def) return echec("Variable inconnue du catalogue GTA.");
  if (!Number.isFinite(s.quantite) || s.quantite === 0 || (!def.signe && s.quantite < 0) || Math.abs(s.quantite) > 100000) return echec(`Quantité invalide pour « ${def.libelle} ».`);
  if ((s.heureDebut && !HHMM.test(s.heureDebut)) || (s.heureFin && !HHMM.test(s.heureFin))) return echec("Heures au format HH:MM.");
  if (def.code === "REGULARISATION" && s.commentaire.trim().length < 5) return echec("Une régularisation doit être motivée (commentaire).");
  const [r] = await db.insert(gtaVariables).values({ idCollaborateur: s.idCollaborateur, date: s.date, code: s.code, quantite: String(s.quantite), heureDebut: s.heureDebut || null, heureFin: s.heureFin || null, commentaire: s.commentaire.trim(), justificatif: (s.justificatif ?? "").trim(), origine: o.origine ?? "manuel", idAuteur: a.idUtilisateur, idTraitement: o.idTraitement ?? null }).returning({ id: gtaVariables.id });
  await leverValidation(db, a, s.idCollaborateur, s.date);
  if (!o.idTraitement) await journal(db, a, "gta_variable_saisie", s.idCollaborateur, s.date, { id: r.id, code: s.code, quantite: s.quantite });
  return { ok: true, id: r.id };
}
export async function annulerVariable(db: Db, a: Acteur, id: number, motif: string): Promise<Resultat> {
  const [v] = await db.select().from(gtaVariables).where(eq(gtaVariables.id, id));
  if (!v || v.statut === "annule") return echec("Variable introuvable ou déjà annulée.");
  const e = await controleEcriture(db, a, v.idCollaborateur, v.date);
  if (e) return echec(e);
  if (motif.trim().length < 3) return echec("Motif d'annulation obligatoire.");
  await db.update(gtaVariables).set({ statut: "annule", commentaire: `${v.commentaire}${v.commentaire ? " ; " : ""}Annulée : ${motif.trim()}` }).where(eq(gtaVariables.id, id));
  await leverValidation(db, a, v.idCollaborateur, v.date);
  await journal(db, a, "gta_variable_annulee", v.idCollaborateur, v.date, { id, code: v.code, quantite: N(v.quantite), motif });
  return { ok: true };
}

// ───────────── Journée : consigne, validation, rejet ─────────────
export async function majConsigne(db: Db, a: Acteur, idCollaborateur: number, date: string, consigne: string, commentaire: string): Promise<Resultat> {
  if (!(await droitGta(db, a, idCollaborateur, "ecriture"))) return echec("Action non autorisée.");
  const [j] = await db.select().from(gtaJournees).where(and(eq(gtaJournees.idCollaborateur, idCollaborateur), eq(gtaJournees.date, date)));
  if (j) await db.update(gtaJournees).set({ consigne: consigne.trim(), commentaire: commentaire.trim(), modifieLe: new Date() }).where(eq(gtaJournees.id, j.id));
  else await db.insert(gtaJournees).values({ idCollaborateur, date, consigne: consigne.trim(), commentaire: commentaire.trim() });
  await journal(db, a, "gta_consigne", idCollaborateur, date, { consigne: consigne.trim() });
  return { ok: true };
}

/** Validation (manager : « validé manager » ; RH : « validé GTA ») ou rejet motivé d'une journée. Impossible avec une anomalie bloquante. */
export async function deciderJournee(db: Db, a: Acteur, idCollaborateur: number, date: string, decision: "valider" | "rejeter", commentaire: string, aujourdhui: string): Promise<Resultat> {
  if (a.role === "COLLABORATEUR" || !(await droitGta(db, a, idCollaborateur, "ecriture"))) return echec("Seuls le manager du salarié et la RH valident les journées.");
  if (a.idCollaborateur === idCollaborateur && a.role !== "RH_ADMIN") return echec("Séparation des fonctions : un manager ne valide pas ses propres temps.");
  if (await periodeCloturee(db, date)) return echec("Période GTA clôturée.");
  if (decision === "rejeter" && commentaire.trim().length < 5) return echec("Un rejet doit être motivé (5 caractères au moins).");
  const d = (await calculerTemps(db, [idCollaborateur], date, date, aujourdhui)).get(idCollaborateur);
  const r = d?.jours[0];
  if (!r) return echec("Journée introuvable.");
  if (decision === "valider" && r.anomalies.some((x) => x.niveau === "bloquante")) return echec("Anomalie bloquante sur la journée : corrigez-la avant de valider.");
  const statut = decision === "rejeter" ? "rejete" : a.role === "RH_ADMIN" ? "valide_gta" : "valide_manager";
  const [j] = await db.select().from(gtaJournees).where(and(eq(gtaJournees.idCollaborateur, idCollaborateur), eq(gtaJournees.date, date)));
  const vals = { statut, resultat: decision === "valider" ? r : null, idValideur: a.idUtilisateur, valideLe: new Date(), commentaire: commentaire.trim() || (j?.commentaire ?? ""), modifieLe: new Date() };
  if (j) await db.update(gtaJournees).set(vals).where(eq(gtaJournees.id, j.id));
  else await db.insert(gtaJournees).values({ idCollaborateur, date, ...vals });
  await journal(db, a, decision === "valider" ? "gta_journee_validee" : "gta_journee_rejetee", idCollaborateur, date, { statut, commentaire: commentaire.trim() || undefined, valide: r.valide, anomalies: r.anomalies.map((x) => x.code) });
  return { ok: true };
}

/** Validation collective : chaque journée est contrôlée ; celles qui ont une anomalie bloquante sont écartées et listées. */
export async function validerJourneesEnMasse(db: Db, a: Acteur, ids: number[], debut: string, fin: string, aujourdhui: string): Promise<Resultat<{ validees: number; ecartees: { id: number; date: string; motif: string }[] }>> {
  if (a.role === "COLLABORATEUR") return echec("Action non autorisée.");
  const autorises: number[] = [];
  for (const id of ids) if ((await droitGta(db, a, id, "ecriture")) && !(a.idCollaborateur === id && a.role !== "RH_ADMIN")) autorises.push(id);
  const calc = await calculerTemps(db, autorises, debut, fin, aujourdhui);
  let validees = 0;
  const ecartees: { id: number; date: string; motif: string }[] = [];
  const statut = a.role === "RH_ADMIN" ? "valide_gta" : "valide_manager";
  for (const [id, d] of calc) for (const r of d.jours) {
    if (r.date > aujourdhui || (!r.plage && !r.segments.length)) continue;
    const st = d.statuts.get(r.date)?.statut;
    if (st === "valide_gta" || (st === "valide_manager" && statut === "valide_manager")) continue;
    if (await periodeCloturee(db, r.date)) { ecartees.push({ id, date: r.date, motif: "Période clôturée" }); continue; }
    const bl = r.anomalies.find((x) => x.niveau === "bloquante");
    if (bl) { ecartees.push({ id, date: r.date, motif: bl.message }); continue; }
    const j = d.statuts.get(r.date);
    const vals = { statut, resultat: r, idValideur: a.idUtilisateur, valideLe: new Date(), modifieLe: new Date() };
    if (j) await db.update(gtaJournees).set(vals).where(eq(gtaJournees.id, j.id)); else await db.insert(gtaJournees).values({ idCollaborateur: id, date: r.date, ...vals });
    validees++;
  }
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_validation_collective", objet: `gta:${debut}:${fin}`, detail: { salaries: autorises.length, validees, ecartees: ecartees.length } });
  return { ok: true, validees, ecartees };
}

// ───────────── Historique d'une journée ─────────────
export async function historiqueJournee(db: Db, a: Acteur, idCollaborateur: number, date: string) {
  if (!(await droitGta(db, a, idCollaborateur, "lecture"))) return null;
  const [badges, plans, vars, jr] = [
    await db.select({ b: gtaBadgeages, email: utilisateurs.email }).from(gtaBadgeages).leftJoin(utilisateurs, eq(utilisateurs.id, gtaBadgeages.idAuteur)).where(and(eq(gtaBadgeages.idCollaborateur, idCollaborateur), eq(gtaBadgeages.date, date))).orderBy(asc(gtaBadgeages.id)),
    await db.select({ p: gtaPlanning, email: utilisateurs.email }).from(gtaPlanning).leftJoin(utilisateurs, eq(utilisateurs.id, gtaPlanning.idAuteur)).where(and(eq(gtaPlanning.idCollaborateur, idCollaborateur), eq(gtaPlanning.date, date))).orderBy(asc(gtaPlanning.id)),
    await db.select({ v: gtaVariables, email: utilisateurs.email }).from(gtaVariables).leftJoin(utilisateurs, eq(utilisateurs.id, gtaVariables.idAuteur)).where(and(eq(gtaVariables.idCollaborateur, idCollaborateur), eq(gtaVariables.date, date))).orderBy(asc(gtaVariables.id)),
    await db.select({ j: journalAudit, email: utilisateurs.email }).from(journalAudit).leftJoin(utilisateurs, eq(utilisateurs.id, journalAudit.idUtilisateur)).where(eq(journalAudit.objet, `gta:${idCollaborateur}:${date}`)).orderBy(desc(journalAudit.id)).limit(50),
  ];
  return { badges, plans, vars, journal: jr };
}

export type { AnomalieGta };

import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, gtaPeriodes, journalAudit, mouvementsSolde } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { ajouterJours } from "./gta";
import { calculerTemps, droitGta, salariesGta, variablesDuMois, type DonneesSalarie, type VariablePaieGta } from "./gta-temps-db";
import { ORDRE_NIVEAU, type AnomalieGta, type Niveau } from "./gta-temps";

/** Périodes GTA mensuelles, compteurs et clôture (lot 40). */
const echec = (erreur: string) => ({ ok: false as const, erreur });
export const premierJ = (a: number, m: number) => `${a}-${String(m).padStart(2, "0")}-01`;
export const dernierJ = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);

export type LigneEtat = {
  id: number; nom: string; prenom: string; service: string; manager: number | null; contrat: string;
  joursPlanifies: number; joursValides: number; joursRejetes: number; theorique: number; valide: number; paye: number; retards: number;
  hs: number; hc: number; nuit: number; dimanche: number; ferie: number; anomalies: (AnomalieGta & { date: string })[]; pire: Niveau | null; variables: VariablePaieGta[];
  sansBadgeage: number; incomplets: number; reposInsuffisants: number; depassements: number;
};
export type EtatPeriode = { annee: number; mois: number; statut: "ouverte" | "cloturee"; periode: typeof gtaPeriodes.$inferSelect | null; lignes: LigneEtat[]; jusquA: string };

export function resumer(d: DonneesSalarie, annee: number, mois: number, jusquA: string): LigneEtat {
  const cle = `${annee}-${String(mois).padStart(2, "0")}`;
  const jours = d.jours.filter((j) => j.date.slice(0, 7) === cle && j.date <= jusquA);
  const anomalies = jours.flatMap((j) => j.anomalies.map((x) => ({ ...x, date: j.date })));
  for (const s of d.semaines) if (s.fin.slice(0, 7) === cle) anomalies.push(...s.anomalies.map((x) => ({ ...x, date: s.fin })));
  const planifies = jours.filter((j) => j.plage || j.segments.length);
  const vars = variablesDuMois(d, annee, mois);
  const q = (c: string) => vars.filter((v) => v.code === c).reduce((s, v) => s + v.quantite, 0);
  const pire = anomalies.reduce<Niveau | null>((p, x) => (!p || ORDRE_NIVEAU[x.niveau] > ORDRE_NIVEAU[p] ? x.niveau : p), null);
  return {
    id: d.c.idCollaborateur, nom: d.c.nom, prenom: d.c.prenom, service: d.c.codeService, manager: d.c.idManager, contrat: d.c.typeContrat,
    joursPlanifies: planifies.length, joursValides: planifies.filter((j) => ["valide_manager", "valide_gta"].includes(d.statuts.get(j.date)?.statut ?? "")).length,
    joursRejetes: planifies.filter((j) => d.statuts.get(j.date)?.statut === "rejete").length,
    theorique: jours.reduce((s, j) => s + j.theorique, 0), valide: jours.reduce((s, j) => s + j.valide, 0), paye: jours.reduce((s, j) => s + j.paye, 0),
    retards: jours.filter((j) => j.retard > 0).length, hs: q("HS25") + q("HS50"), hc: q("HC10") + q("HC25"), nuit: q("NUIT"), dimanche: q("DIMANCHE"), ferie: q("FERIE"),
    anomalies, pire, variables: vars,
    sansBadgeage: anomalies.filter((x) => x.code === "JOURNEE_SANS_BADGEAGE").length, incomplets: anomalies.filter((x) => ["SORTIE_MANQUANTE", "SORTIE_SANS_ENTREE", "DOUBLE_ENTREE"].includes(x.code)).length,
    reposInsuffisants: anomalies.filter((x) => x.code === "REPOS_INSUFFISANT").length, depassements: anomalies.filter((x) => ["DUREE_JOUR", "DUREE_SEMAINE", "AMPLITUDE"].includes(x.code)).length,
  };
}

/** État d'une période GTA pour le périmètre de l'acteur (calcul complet à la volée ; jours futurs exclus des anomalies). */
export async function etatPeriode(db: Db, a: Acteur, annee: number, mois: number, aujourdhui: string, f: { service?: string; manager?: number; ids?: number[] } = {}): Promise<EtatPeriode> {
  const [p] = await db.select().from(gtaPeriodes).where(and(eq(gtaPeriodes.annee, annee), eq(gtaPeriodes.mois, mois)));
  const debut = premierJ(annee, mois), fin = dernierJ(annee, mois), jusquA = fin < aujourdhui ? fin : aujourdhui;
  const sal = (await salariesGta(db, a, f)).filter((c) => c.dateEmbauche <= fin && (!c.dateSortie || c.dateSortie >= debut));
  const calc = await calculerTemps(db, sal.map((c) => c.idCollaborateur), debut, fin, aujourdhui);
  const lignes = sal.map((c) => calc.get(c.idCollaborateur)).filter((d): d is DonneesSalarie => !!d).map((d) => resumer(d, annee, mois, jusquA));
  return { annee, mois, statut: p?.statut === "cloturee" ? "cloturee" : "ouverte", periode: p ?? null, lignes, jusquA };
}

/** Clôture : aucune anomalie bloquante et toutes les journées travaillées ou planifiées validées. Les variables de paie sont figées. */
export async function cloturerPeriode(db: Db, a: Acteur, annee: number, mois: number, aujourdhui: string): Promise<Resultat<{ salaries: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Seule la RH (responsable GTA) clôture une période.");
  const fin = dernierJ(annee, mois);
  if (fin >= aujourdhui) return echec("Le mois n'est pas terminé : la clôture est possible à partir du lendemain du dernier jour.");
  const [p] = await db.select().from(gtaPeriodes).where(and(eq(gtaPeriodes.annee, annee), eq(gtaPeriodes.mois, mois)));
  if (p?.statut === "cloturee") return echec("Période déjà clôturée.");
  const e = await etatPeriode(db, a, annee, mois, aujourdhui);
  const bloq = e.lignes.filter((l) => l.anomalies.some((x) => x.niveau === "bloquante"));
  if (bloq.length) return echec(`${bloq.length} salarié(s) avec une anomalie bloquante (ex. ${bloq.slice(0, 3).map((l) => `${l.prenom} ${l.nom}`).join(", ")}) : corrigez avant de clôturer.`);
  const nonValides = e.lignes.filter((l) => l.joursValides < l.joursPlanifies);
  if (nonValides.length) return echec(`${nonValides.length} salarié(s) avec des journées non validées (ex. ${nonValides.slice(0, 3).map((l) => `${l.prenom} ${l.nom} : ${l.joursPlanifies - l.joursValides} j`).join(", ")}) : faites valider avant de clôturer.`);
  const resultat = { calculeLe: new Date().toISOString(), salaries: e.lignes.map((l) => ({ id: l.id, nom: `${l.prenom} ${l.nom}`, variables: l.variables })) };
  const vals = { statut: "cloturee", resultat, idCloturePar: a.idUtilisateur, clotureLe: new Date() };
  if (p) await db.update(gtaPeriodes).set(vals).where(eq(gtaPeriodes.id, p.id)); else await db.insert(gtaPeriodes).values({ annee, mois, ...vals });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_periode_cloturee", objet: `gta-periode:${annee}-${mois}`, detail: { salaries: e.lignes.length, variables: e.lignes.reduce((s, l) => s + l.variables.length, 0) } });
  return { ok: true, salaries: e.lignes.length };
}

export async function rouvrirPeriode(db: Db, a: Acteur, annee: number, mois: number, motif: string): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return echec("Seule la RH (administrateur GTA) rouvre une période.");
  if (motif.trim().length < 10) return echec("Motif de réouverture obligatoire (10 caractères au moins).");
  const [p] = await db.select().from(gtaPeriodes).where(and(eq(gtaPeriodes.annee, annee), eq(gtaPeriodes.mois, mois)));
  if (!p || p.statut !== "cloturee") return echec("Période non clôturée.");
  await db.update(gtaPeriodes).set({ statut: "ouverte", motifReouverture: motif.trim() }).where(eq(gtaPeriodes.id, p.id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_periode_rouverte", objet: `gta-periode:${annee}-${mois}`, detail: { motif: motif.trim(), dejaExportee: !!p.exporteLe } });
  return { ok: true };
}

export async function listerPeriodesGta(db: Db) {
  return db.select().from(gtaPeriodes).orderBy(desc(gtaPeriodes.annee), desc(gtaPeriodes.mois));
}

// ───────────── Compteurs individuels ─────────────
export type CompteursAnnee = { mois: { mois: number; theorique: number; valide: number; paye: number; hs25: number; hs50: number; hc10: number; hc25: number; nuit: number; dimanche: number; ferie: number; retards: number; absences: number }[]; soldes: { cp: number; rtt: number }; mouvements: (typeof mouvementsSolde.$inferSelect)[] };
export async function compteursSalarie(db: Db, a: Acteur, id: number, annee: number, aujourdhui: string): Promise<CompteursAnnee | null> {
  if (!(await droitGta(db, a, id, "lecture"))) return null;
  const debut = `${annee}-01-01`, fin0 = `${annee}-12-31`, fin = fin0 < aujourdhui ? fin0 : ajouterJours(aujourdhui, -1);
  if (fin < debut) return { mois: [], soldes: { cp: 0, rtt: 0 }, mouvements: [] };
  const d = (await calculerTemps(db, [id], debut, fin, aujourdhui)).get(id)!;
  const mois = [];
  for (let m = 1; m <= Number(fin.slice(5, 7)); m++) {
    const cle = `${annee}-${String(m).padStart(2, "0")}`, j = d.jours.filter((x) => x.date.slice(0, 7) === cle), sem = d.semaines.filter((s) => s.fin.slice(0, 7) === cle);
    const s = (f: (x: typeof j[number]) => number) => j.reduce((t, x) => t + f(x), 0), w = (f: (x: typeof sem[number]) => number) => sem.reduce((t, x) => t + f(x), 0);
    mois.push({ mois: m, theorique: s((x) => x.theorique), valide: s((x) => x.valide), paye: s((x) => x.paye), hs25: w((x) => x.hs25), hs50: w((x) => x.hs50), hc10: w((x) => x.hc10), hc25: w((x) => x.hc25), nuit: s((x) => x.nuit), dimanche: s((x) => x.dimancheMin), ferie: s((x) => x.ferieMin), retards: j.filter((x) => x.retard > 0).length, absences: j.filter((x) => x.absence).length });
  }
  const mouvements = await db.select().from(mouvementsSolde).where(eq(mouvementsSolde.idCollaborateur, id)).orderBy(desc(mouvementsSolde.id)).limit(100);
  return { mois, soldes: { cp: Number(d.c.soldeCp), rtt: Number(d.c.soldeRtt) }, mouvements };
}

/** Ajustement manuel d'un compteur CP ou RTT : jamais d'écrasement, un mouvement positif ou négatif motivé, daté et journalisé. */
export async function ajusterCompteur(db: Db, a: Acteur, o: { idCollaborateur: number; type: "CP" | "RTT"; jours: number; motif: string; dateEffet: string; justificatif: string }): Promise<Resultat<{ solde: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Seule la RH ajuste les compteurs.");
  if (o.type !== "CP" && o.type !== "RTT") return echec("Compteur inconnu.");
  if (!Number.isFinite(o.jours) || o.jours === 0 || Math.abs(o.jours) > 60 || Math.round(o.jours * 2) !== o.jours * 2) return echec("Nombre de jours invalide (par demi-journée, 60 au plus).");
  if (o.motif.trim().length < 5) return echec("Motif obligatoire (5 caractères au moins).");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.dateEffet)) return echec("Date d'effet obligatoire.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, o.idCollaborateur));
  if (!c) return echec("Salarié introuvable.");
  const col = o.type === "CP" ? collaborateurs.soldeCp : collaborateurs.soldeRtt;
  const avant = Number(o.type === "CP" ? c.soldeCp : c.soldeRtt), apres = Math.round((avant + o.jours) * 10) / 10;
  if (apres < 0) return echec(`Le solde deviendrait négatif (${apres.toLocaleString("fr-FR")} j).`);
  await db.update(collaborateurs).set(o.type === "CP" ? { soldeCp: sql`${col} + ${o.jours}` } : { soldeRtt: sql`${col} + ${o.jours}` }).where(eq(collaborateurs.idCollaborateur, o.idCollaborateur));
  await db.insert(mouvementsSolde).values({ idCollaborateur: o.idCollaborateur, typeSolde: o.type, jours: String(o.jours), motif: `Ajustement : ${o.motif.trim()} (effet au ${o.dateEffet.split("-").reverse().join("/")}${o.justificatif.trim() ? ` ; justificatif : ${o.justificatif.trim()}` : ""})` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_compteur_ajuste", objet: String(o.idCollaborateur), detail: { compteur: o.type, avant, apres, jours: o.jours, motif: o.motif.trim(), dateEffet: o.dateEffet } });
  return { ok: true, solde: apres };
}

/** Demandes d'absence en attente sur le périmètre (tableau de bord). */
export async function absencesEnAttente(db: Db, a: Acteur): Promise<number> {
  const ids = new Set((await salariesGta(db, a)).map((c) => c.idCollaborateur));
  const l = await db.select({ id: demandesAbsence.idCollaborateur }).from(demandesAbsence).where(eq(demandesAbsence.statut, "soumise"));
  return l.filter((x) => ids.has(x.id)).length;
}

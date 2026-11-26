import { and, asc, eq, inArray, isNull, lt, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, emplois, journalAudit, offres, postes, visitesMedicales } from "@/db/schema";
import { codePositionSuivant } from "./entree";
import { bu, csp, etablissement } from "./organisation";
import { ajouterJours } from "./gta";

/**
 * Données demandées par l'équipe projet (lot 77), appliquées une seule fois au démarrage et tracées au journal :
 *  - CDD dont la date de fin est dépassée : prolongés jusqu'au 31/12/2028 ;
 *  - visites médicales réalisées pour la plupart des salariés ;
 *  - offres de recrutement reliées à une position à pourvoir du module Entrée (créée si aucune ne convient).
 * Aucun mot de passe, compte ou document n'est modifié.
 */
const dejaFait = async (db: Db, action: string) => (await db.select({ id: journalAudit.id }).from(journalAudit).where(eq(journalAudit.action, action)).limit(1)).length > 0;
const hasard = (a: number, b: number) => { let x = (a * 2654435761 + b * 40503) >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x % 10000) / 10000; };
export const FIN_CDD_PROLONGES = "2028-12-31";

export async function prolongerCddEchus(db: Db, dateRef: string): Promise<number> {
  if (await dejaFait(db, "cdd_prolonges")) return 0;
  const l = await db.select({ id: collaborateurs.idCollaborateur, fin: collaborateurs.dateFinContrat }).from(collaborateurs)
    .where(and(eq(collaborateurs.typeContrat, "CDD"), lt(collaborateurs.dateFinContrat, dateRef), isNull(collaborateurs.dateSortie), ne(collaborateurs.statut, "sorti")));
  if (l.length) await db.update(collaborateurs).set({ dateFinContrat: FIN_CDD_PROLONGES }).where(inArray(collaborateurs.idCollaborateur, l.map((x) => x.id)));
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "cdd_prolonges", objet: String(l.length), detail: { nouvelleFin: FIN_CDD_PROLONGES, salaries: l.map((x) => ({ id: x.id, ancienneFin: x.fin })) } });
  return l.length;
}

/** Visites réalisées : visite d'embauche dans le mois suivant l'entrée, puis visite périodique dans les 3 dernières années. ~85 % des salariés. */
export async function completerVisitesMedicales(db: Db, dateRef: string): Promise<number> {
  if (await dejaFait(db, "visites_completees")) return 0;
  const cs = await db.select().from(collaborateurs).where(ne(collaborateurs.statut, "sorti"));
  const avec = new Set((await db.select({ id: visitesMedicales.idCollaborateur }).from(visitesMedicales)).map((x) => x.id));
  const lignes: (typeof visitesMedicales.$inferInsert)[] = [];
  for (const c of cs) {
    if (c.typeContrat === "Freelance" || avec.has(c.idCollaborateur) || hasard(c.idCollaborateur, 77) > 0.85) continue;
    const embauche = ajouterJours(c.dateEmbauche, 10 + Math.round(hasard(c.idCollaborateur, 1) * 20));
    if (embauche < dateRef) lignes.push({ idCollaborateur: c.idCollaborateur, dateVisite: embauche, type: "embauche" });
    const periodique = ajouterJours(dateRef, -(60 + Math.round(hasard(c.idCollaborateur, 2) * 1000)));
    if (periodique > ajouterJours(embauche, 180)) lignes.push({ idCollaborateur: c.idCollaborateur, dateVisite: periodique, type: "périodique" });
  }
  for (let i = 0; i < lignes.length; i += 500) await db.insert(visitesMedicales).values(lignes.slice(i, i + 500));
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "visites_completees", objet: String(lignes.length), detail: { salaries: new Set(lignes.map((x) => x.idCollaborateur)).size } });
  return lignes.length;
}

const mots = (s: string) => new Set(s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((m) => m.length > 2));
/** Note de correspondance offre / position : même service (2), mots communs de l'intitulé (3 par mot), même contrat (1). */
export function noteCorrespondance(o: { intitule: string; codeService: string; typeContrat: string }, p: { intitule: string; codeService: string; typeContrat: string }) {
  const a = mots(o.intitule), b = mots(p.intitule);
  return (o.codeService === p.codeService ? 2 : 0) + [...a].filter((m) => b.has(m)).length * 3 + (o.typeContrat === p.typeContrat ? 1 : 0);
}

/** Relie une offre à la meilleure position à pourvoir libre ; à défaut, crée la position (rattachée à l'emploi de même intitulé s'il existe). */
export async function lierOffreAPosition(db: Db, idOffre: number): Promise<{ code: string; cree: boolean } | null> {
  const [o] = await db.select().from(offres).where(eq(offres.id, idOffre));
  if (!o) return null;
  if (o.idPoste) { const [p] = await db.select().from(postes).where(eq(postes.id, o.idPoste)); if (p) return { code: p.code, cree: false }; }
  const prises = new Set((await db.select({ p: offres.idPoste }).from(offres)).map((x) => x.p).filter((x): x is number => x !== null));
  const libres = (await db.select().from(postes).where(and(eq(postes.statut, "ouvert"), isNull(postes.idTitulaire))).orderBy(asc(postes.id))).filter((p) => !prises.has(p.id));
  const meilleure = libres.map((p) => ({ p, n: noteCorrespondance(o, p) })).filter((x) => x.n >= 5).sort((x, y) => y.n - x.n)[0];
  if (meilleure) { await db.update(offres).set({ idPoste: meilleure.p.id }).where(eq(offres.id, o.id)); return { code: meilleure.p.code, cree: false }; }
  const [e] = await db.select().from(emplois).where(eq(emplois.intitule, o.intitule)).limit(1);
  const ref = (await db.select().from(collaborateurs).where(and(eq(collaborateurs.codeService, o.codeService), eq(collaborateurs.intitulePoste, o.intitule))).limit(1))[0];
  const niveau = e?.niveauClassification ?? ref?.niveauClassification ?? "Employé N2";
  const code = codePositionSuivant((await db.select({ c: postes.code }).from(postes)).map((x) => x.c));
  const [p] = await db.insert(postes).values({
    code, intitule: o.intitule.slice(0, 100), codeService: o.codeService, bu: bu(o.codeService), etablissement: etablissement(o.codeService, o.id), csp: csp(niveau), niveauClassification: niveau,
    typeContrat: o.typeContrat, salaireReference: ref?.salaireBrutMensuel ?? null, idManagerPoste: o.idManager, statut: "ouvert", idEmploi: e?.id ?? null,
    fichePoste: o.description ?? null,
  }).returning({ id: postes.id });
  await db.update(offres).set({ idPoste: p.id }).where(eq(offres.id, o.id));
  return { code, cree: true };
}

/** Une position peut être reliée à une offre si elle est à pourvoir (ouverte, sans titulaire) et libre de toute autre offre. */
export async function positionLibre(db: Db, idPoste: number, idOffre: number | null = null): Promise<boolean> {
  const [p] = await db.select().from(postes).where(eq(postes.id, idPoste));
  if (!p || p.statut !== "ouvert" || p.idTitulaire) return false;
  const autres = await db.select({ id: offres.id }).from(offres).where(eq(offres.idPoste, idPoste));
  return autres.every((x) => x.id === idOffre);
}

/** Positions à pourvoir proposées dans le formulaire d'une offre (libres, ou déjà reliées à cette offre). */
export async function positionsPourOffre(db: Db, idOffre: number | null = null) {
  const prises = new Map((await db.select({ p: offres.idPoste, id: offres.id }).from(offres)).filter((x) => x.p !== null).map((x) => [x.p!, x.id]));
  return (await db.select().from(postes).where(and(eq(postes.statut, "ouvert"), isNull(postes.idTitulaire))).orderBy(asc(postes.code)))
    .filter((p) => !prises.has(p.id) || prises.get(p.id) === idOffre).map((p) => ({ valeur: String(p.id), libelle: `${p.code} · ${p.intitule} · ${p.codeService} · ${p.typeContrat}` }));
}

export async function lierOffresAuxPositions(db: Db): Promise<{ liees: number; creees: number }> {
  if (await dejaFait(db, "offres_liees_positions")) return { liees: 0, creees: 0 };
  const l = await db.select({ id: offres.id }).from(offres).where(isNull(offres.idPoste)).orderBy(asc(offres.id));
  let liees = 0, creees = 0;
  const detail: { offre: number; position: string; creee: boolean }[] = [];
  for (const o of l) { const r = await lierOffreAPosition(db, o.id); if (r) { liees++; if (r.cree) creees++; detail.push({ offre: o.id, position: r.code, creee: r.cree }); } }
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "offres_liees_positions", objet: String(liees), detail: { creees, liens: detail } });
  return { liees, creees };
}

export async function appliquerDonneesLot77(db: Db, dateRef: string) {
  return { cdd: await prolongerCddEchus(db, dateRef), visites: await completerVisitesMedicales(db, dateRef), offres: await lierOffresAuxPositions(db) };
}

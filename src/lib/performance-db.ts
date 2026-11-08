import { and, asc, desc, eq, inArray, ne, or } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { campagnes, collaborateurs, entretiensPerf, journalAudit, objectifs, potentiels } from "@/db/schema";
import { lireDate } from "./import-csv";
import { frDate } from "./gta";
import { notifier, utilisateursDeCollaborateurs, utilisateursRH } from "./notifications-db";
import {
  manques, motifOk, niveauPerformance, SECTIONS, STATUTS_OBJECTIF, validerCampagne, validerObjectif, LIBELLE_TYPE,
  type CleSection, type StatutObjectif, type TypeEntretien,
} from "./performance";

export type Acteur = { idUtilisateur: number; idCollaborateur: number | null; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" };
type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const audit = (db: Db, a: Acteur, action: string, objet: number, detail: Record<string, unknown> = {}) => db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action, objet: String(objet), detail });
const estRH = (a: Acteur) => a.role === "RH_ADMIN";

/** Personnes dont l'acteur est le manager direct. */
async function equipeDe(db: Db, a: Acteur): Promise<number[]> {
  if (a.idCollaborateur === null) return [];
  return (await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(and(eq(collaborateurs.idManager, a.idCollaborateur), ne(collaborateurs.statut, "sorti")))).map((x) => x.id);
}
/** L'acteur peut-il suivre cette personne (RH, son manager direct, ou lui-même) ? */
async function peutSuivre(db: Db, a: Acteur, idCollab: number): Promise<boolean> {
  if (estRH(a)) return true;
  if (a.idCollaborateur === idCollab) return true;
  if (a.role !== "MANAGER" || a.idCollaborateur === null) return false;
  const [c] = await db.select({ m: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollab));
  return c?.m === a.idCollaborateur;
}

/* ============================== Campagnes ============================== */

export type SaisieCampagne = { intitule: string; typeEntretien: string; annee: number; dateDebut: string; dateFin: string; services?: string };

export async function creerCampagne(db: Db, a: Acteur, d: SaisieCampagne): Promise<Res<{ id: number }>> {
  if (!estRH(a)) return echec("Seuls les RH peuvent créer une campagne.");
  const dd = lireDate(d.dateDebut), df = lireDate(d.dateFin);
  const e = validerCampagne({ ...d, dateDebut: dd ?? "", dateFin: df ?? "" }); if (e) return echec(e);
  const services = (d.services ?? "").split(/[,;]/).map((x) => x.trim().toUpperCase()).filter(Boolean).join(",");
  const [r] = await db.insert(campagnes).values({ intitule: d.intitule.trim(), typeEntretien: d.typeEntretien, annee: d.annee, dateDebut: dd!, dateFin: df!, services: services || null, idCreateur: a.idUtilisateur }).returning({ id: campagnes.id });
  await audit(db, a, "campagne_creee", r.id, { intitule: d.intitule });
  return { ok: true, id: r.id };
}

/** Population concernée par une campagne : personnes en poste, avec un manager actif, dans les services visés. */
export async function populationCampagne(db: Db, c: { services: string | null }) {
  const codes = (c.services ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const tous = await db.select({ id: collaborateurs.idCollaborateur, idManager: collaborateurs.idManager, service: collaborateurs.codeService, statut: collaborateurs.statut }).from(collaborateurs);
  const actifs = new Map(tous.filter((t) => t.statut !== "sorti").map((t) => [t.id, t]));
  const dansPerimetre = [...actifs.values()].filter((t) => codes.length === 0 || codes.includes(t.service.toUpperCase()));
  const concernes = dansPerimetre.filter((t) => t.idManager !== null && t.idManager !== t.id && actifs.has(t.idManager));
  return { concernes, sansManager: dansPerimetre.length - concernes.length };
}

export async function ouvrirCampagne(db: Db, a: Acteur, id: number): Promise<Res<{ crees: number; sansManager: number }>> {
  if (!estRH(a)) return echec("Seuls les RH peuvent ouvrir une campagne.");
  const [c] = await db.select().from(campagnes).where(eq(campagnes.id, id));
  if (!c) return echec("Campagne introuvable.");
  if (c.statut !== "Brouillon") return echec("Seule une campagne en brouillon peut être ouverte.");
  const { concernes, sansManager } = await populationCampagne(db, c);
  if (concernes.length === 0) return echec("Aucun collaborateur n'est concerné par cette campagne (vérifiez les services et les managers).");
  await db.insert(entretiensPerf).values(concernes.map((p) => ({ idCampagne: id, idCollaborateur: p.id, idManager: p.idManager! })));
  await db.update(campagnes).set({ statut: "Ouverte" }).where(eq(campagnes.id, id));
  await audit(db, a, "campagne_ouverte", id, { entretiens: concernes.length });
  const managers = [...new Set(concernes.map((p) => p.idManager))];
  await notifier(db, await utilisateursDeCollaborateurs(db, managers), { titre: `Campagne ouverte : ${c.intitule}`, message: `Entretiens à mener avant le ${frDate(c.dateFin)}.`, lien: "/performance" });
  await notifier(db, await utilisateursDeCollaborateurs(db, concernes.map((p) => p.id)), { titre: `${LIBELLE_TYPE[c.typeEntretien as TypeEntretien]} à venir`, message: `Votre manager va vous recevoir avant le ${frDate(c.dateFin)}.`, lien: "/performance" });
  return { ok: true, crees: concernes.length, sansManager };
}

export async function cloturerCampagne(db: Db, a: Acteur, id: number): Promise<Res> {
  if (!estRH(a)) return echec("Seuls les RH peuvent clôturer une campagne.");
  const [c] = await db.select().from(campagnes).where(eq(campagnes.id, id));
  if (!c) return echec("Campagne introuvable.");
  if (c.statut !== "Ouverte") return echec("Seule une campagne ouverte peut être clôturée.");
  await db.update(campagnes).set({ statut: "Clôturée" }).where(eq(campagnes.id, id));
  await audit(db, a, "campagne_cloturee", id);
  return { ok: true };
}

export async function listerCampagnes(db: Db, a: Acteur) {
  if (!estRH(a)) return [];
  const cs = await db.select().from(campagnes).orderBy(desc(campagnes.annee), desc(campagnes.id));
  const es = cs.length ? await db.select({ idCampagne: entretiensPerf.idCampagne, statut: entretiensPerf.statut }).from(entretiensPerf).where(inArray(entretiensPerf.idCampagne, cs.map((c) => c.id))) : [];
  return cs.map((c) => {
    const mine = es.filter((e) => e.idCampagne === c.id);
    const signes = mine.filter((e) => e.statut === "signe").length;
    return { c, total: mine.length, signes, soumis: mine.filter((e) => e.statut === "soumis").length, tauxSigne: mine.length ? Math.round((signes / mine.length) * 100) : 0 };
  });
}

/* ============================== Entretiens ============================== */

export type VueEntretien = Awaited<ReturnType<typeof listerEntretiens>>[number];

/** RH : tous ; manager : ceux qu'il conduit et les siens ; collaborateur : les siens. */
export async function listerEntretiens(db: Db, a: Acteur, f: { idCampagne?: number; statut?: string; role?: "manager" | "collaborateur" } = {}) {
  const cond = [];
  if (f.idCampagne) cond.push(eq(entretiensPerf.idCampagne, f.idCampagne));
  if (f.statut) cond.push(eq(entretiensPerf.statut, f.statut));
  const moi = a.idCollaborateur ?? -1;
  if (f.role === "manager") cond.push(eq(entretiensPerf.idManager, moi));
  else if (f.role === "collaborateur") cond.push(eq(entretiensPerf.idCollaborateur, moi));
  else if (!estRH(a)) cond.push(or(eq(entretiensPerf.idManager, moi), eq(entretiensPerf.idCollaborateur, moi))!);
  const l = await db.select({ e: entretiensPerf, c: { id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService, poste: collaborateurs.intitulePoste }, camp: { id: campagnes.id, intitule: campagnes.intitule, typeEntretien: campagnes.typeEntretien, annee: campagnes.annee, dateFin: campagnes.dateFin, statut: campagnes.statut } })
    .from(entretiensPerf).innerJoin(collaborateurs, eq(entretiensPerf.idCollaborateur, collaborateurs.idCollaborateur)).innerJoin(campagnes, eq(entretiensPerf.idCampagne, campagnes.id))
    .where(cond.length ? and(...cond) : undefined).orderBy(desc(campagnes.annee), asc(collaborateurs.nom), asc(collaborateurs.prenom));
  return l;
}

/** Détail d'un entretien. Le collaborateur ne voit les évaluations du manager qu'une fois l'entretien soumis. */
export async function getEntretien(db: Db, a: Acteur, id: number) {
  const [x] = await db.select({ e: entretiensPerf, camp: campagnes, c: { id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService, poste: collaborateurs.intitulePoste, competences: collaborateurs.competencesCles } })
    .from(entretiensPerf).innerJoin(campagnes, eq(entretiensPerf.idCampagne, campagnes.id)).innerJoin(collaborateurs, eq(entretiensPerf.idCollaborateur, collaborateurs.idCollaborateur)).where(eq(entretiensPerf.id, id));
  if (!x) return null;
  const moi = a.idCollaborateur;
  const estManager = moi !== null && x.e.idManager === moi, estLui = moi !== null && x.e.idCollaborateur === moi;
  if (!estRH(a) && !estManager && !estLui) return null;
  const [m] = await db.select({ prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, x.e.idManager));
  const masque = estLui && !estManager && !estRH(a) && (x.e.statut === "brouillon" || x.e.statut === "en_cours");
  const e = masque ? { ...x.e, bilanPeriode: null, evaluationCompetences: null, souhaitsEvolution: null, besoinsFormation: null, syntheseManager: null, noteGlobale: null } : x.e;
  const obj = await db.select().from(objectifs).where(eq(objectifs.idEntretien, id)).orderBy(asc(objectifs.echeance));
  return { e, camp: x.camp, c: x.c, manager: m ? `${m.prenom} ${m.nom}` : "—", estManager, estLui, masque, modifiable: estManager && (x.e.statut === "brouillon" || x.e.statut === "en_cours") && x.camp.statut === "Ouverte", signable: estLui && !estManager && x.e.statut === "soumis" && x.camp.statut === "Ouverte", objectifs: obj };
}

export type SaisieEntretien = Partial<Record<CleSection, string>> & { dateEntretien?: string; noteGlobale?: number | null };

export async function saisirEntretien(db: Db, a: Acteur, id: number, d: SaisieEntretien, soumettre: boolean, ref: string): Promise<Res> {
  const x = await getEntretien(db, a, id);
  if (!x) return echec("Entretien introuvable.");
  if (!x.estManager) return echec("Seul le manager de la personne conduit et renseigne l'entretien.");
  if (x.camp.statut !== "Ouverte") return echec("La campagne n'est pas ouverte.");
  if (x.e.statut === "soumis" || x.e.statut === "signe") return echec("Cet entretien est déjà soumis : il n'est plus modifiable.");
  const date = d.dateEntretien ? lireDate(d.dateEntretien) : null;
  if (d.dateEntretien && !date) return echec("Date d'entretien invalide.");
  if (date && date > ref) return echec("La date de l'entretien ne peut pas être dans le futur.");
  if (d.noteGlobale != null && (!Number.isInteger(d.noteGlobale) || d.noteGlobale < 1 || d.noteGlobale > 4)) return echec("La note globale doit être comprise entre 1 et 4.");
  const nouveau = { dateEntretien: date, noteGlobale: d.noteGlobale ?? null, ...Object.fromEntries(SECTIONS.map((s) => [s.cle, (d[s.cle] ?? "").slice(0, 4000) || null])) } as Record<string, unknown> & { dateEntretien: string | null; noteGlobale: number | null };
  if (soumettre) {
    const m = manques(nouveau as never);
    if (m.length) return echec(`Pour soumettre l'entretien, renseignez : ${m.join(", ")}.`);
  }
  await db.update(entretiensPerf).set({ ...nouveau, statut: soumettre ? "soumis" : "en_cours", soumisLe: soumettre ? new Date() : null, majLe: new Date() } as never).where(eq(entretiensPerf.id, id));
  if (soumettre) {
    await audit(db, a, "entretien_soumis", id);
    await notifier(db, await utilisateursDeCollaborateurs(db, [x.e.idCollaborateur]), { titre: "Votre entretien est prêt à être signé", message: x.camp.intitule, lien: `/performance/entretiens/${id}` });
  }
  return { ok: true };
}

export async function signerEntretien(db: Db, a: Acteur, id: number, commentaire: string): Promise<Res> {
  const x = await getEntretien(db, a, id);
  if (!x) return echec("Entretien introuvable.");
  if (!x.estLui || x.estManager) return echec("Seul le collaborateur concerné peut signer son entretien.");
  if (x.camp.statut !== "Ouverte") return echec("La campagne n'est pas ouverte.");
  if (x.e.statut !== "soumis") return echec("L'entretien n'est pas encore prêt à être signé.");
  await db.update(entretiensPerf).set({ statut: "signe", signeLe: new Date(), commentaireCollaborateur: commentaire.trim().slice(0, 2000) || null, majLe: new Date() }).where(eq(entretiensPerf.id, id));
  await audit(db, a, "entretien_signe", id);
  await notifier(db, [...(await utilisateursDeCollaborateurs(db, [x.e.idManager])), ...(await utilisateursRH(db))], { titre: `Entretien signé : ${x.c.prenom} ${x.c.nom}`, message: x.camp.intitule, lien: `/performance/entretiens/${id}` });
  return { ok: true };
}

/** Les RH peuvent rouvrir un entretien soumis ou signé (motif obligatoire) : les signatures sont effacées. */
export async function rouvrirEntretien(db: Db, a: Acteur, id: number, motif: string): Promise<Res> {
  if (!estRH(a)) return echec("Seuls les RH peuvent rouvrir un entretien.");
  if (!motifOk(motif)) return echec("Le motif de réouverture est obligatoire.");
  const x = await getEntretien(db, a, id);
  if (!x) return echec("Entretien introuvable.");
  if (x.e.statut !== "soumis" && x.e.statut !== "signe") return echec("Cet entretien n'est pas verrouillé.");
  if (x.camp.statut !== "Ouverte") return echec("La campagne est clôturée.");
  await db.update(entretiensPerf).set({ statut: "en_cours", soumisLe: null, signeLe: null, commentaireCollaborateur: null, majLe: new Date() }).where(eq(entretiensPerf.id, id));
  await audit(db, a, "entretien_rouvert", id, { motif });
  await notifier(db, await utilisateursDeCollaborateurs(db, [x.e.idManager]), { titre: `Entretien rouvert : ${x.c.prenom} ${x.c.nom}`, message: motif.trim(), lien: `/performance/entretiens/${id}` });
  return { ok: true };
}

/** Les 3 derniers entretiens soumis ou signés d'une personne (hors évaluations masquées). */
export async function historiqueEntretiens(db: Db, a: Acteur, idCollab: number, limite = 3) {
  if (!(await peutSuivre(db, a, idCollab))) return [];
  const l = await db.select({ e: entretiensPerf, camp: { intitule: campagnes.intitule, typeEntretien: campagnes.typeEntretien, annee: campagnes.annee } }).from(entretiensPerf).innerJoin(campagnes, eq(entretiensPerf.idCampagne, campagnes.id))
    .where(and(eq(entretiensPerf.idCollaborateur, idCollab), inArray(entretiensPerf.statut, ["soumis", "signe"]))).orderBy(desc(campagnes.annee), desc(entretiensPerf.id)).limit(limite);
  return l;
}

/* ============================== Objectifs ============================== */

export async function creerObjectif(db: Db, a: Acteur, d: { idCollaborateur: number; intitule: string; description?: string; echeance: string; idEntretien?: number | null }, ref: string): Promise<Res<{ id: number }>> {
  if (a.role === "COLLABORATEUR" || !(await peutSuivre(db, a, d.idCollaborateur)) || (a.idCollaborateur === d.idCollaborateur && !estRH(a))) return echec("Seuls les RH et le manager de la personne fixent ses objectifs.");
  const ech = lireDate(d.echeance) ?? "";
  const e = validerObjectif({ intitule: d.intitule, echeance: ech }, ref); if (e) return echec(e);
  const [r] = await db.insert(objectifs).values({ idCollaborateur: d.idCollaborateur, idEntretien: d.idEntretien ?? null, intitule: d.intitule.trim(), description: d.description?.trim() || null, echeance: ech, idCreateur: a.idUtilisateur }).returning({ id: objectifs.id });
  await audit(db, a, "objectif_cree", r.id, { idCollaborateur: d.idCollaborateur });
  if (a.idCollaborateur !== d.idCollaborateur) await notifier(db, await utilisateursDeCollaborateurs(db, [d.idCollaborateur]), { titre: "Nouvel objectif fixé", message: d.intitule.trim(), lien: "/performance/objectifs" });
  return { ok: true, id: r.id };
}

/** Mise à jour de l'avancement : la personne concernée, son manager ou les RH. */
export async function majObjectif(db: Db, a: Acteur, id: number, d: { avancement: number; statut: string }): Promise<Res> {
  const [o] = await db.select().from(objectifs).where(eq(objectifs.id, id));
  if (!o || !(await peutSuivre(db, a, o.idCollaborateur))) return echec("Objectif introuvable.");
  if (!Number.isInteger(d.avancement) || d.avancement < 0 || d.avancement > 100) return echec("L'avancement doit être compris entre 0 et 100.");
  if (!(STATUTS_OBJECTIF as readonly string[]).includes(d.statut)) return echec("Statut inconnu.");
  const statut = d.statut as StatutObjectif;
  if (statut === "atteint" && d.avancement < 100) d = { ...d, avancement: 100 };
  if (statut === "en_cours" && d.avancement === 100) return echec("Un objectif à 100 % doit être marqué « Atteint ».");
  const colabSeul = a.idCollaborateur === o.idCollaborateur && !estRH(a) && a.role !== "MANAGER";
  if (colabSeul && statut !== "en_cours" && statut !== "atteint") return echec("Seul votre manager peut abandonner un objectif ou le déclarer non atteint.");
  await db.update(objectifs).set({ avancement: d.avancement, statut, majLe: new Date() }).where(eq(objectifs.id, id));
  return { ok: true };
}

export async function listerObjectifs(db: Db, a: Acteur, f: { idCollaborateur?: number } = {}) {
  const cond = [];
  if (f.idCollaborateur) cond.push(eq(objectifs.idCollaborateur, f.idCollaborateur));
  else if (!estRH(a)) {
    const ids = [...(await equipeDe(db, a)), ...(a.idCollaborateur !== null ? [a.idCollaborateur] : [])];
    if (ids.length === 0) return [];
    cond.push(inArray(objectifs.idCollaborateur, ids));
  } else if (f.idCollaborateur) { /* RH */ }
  if (f.idCollaborateur && !(await peutSuivre(db, a, f.idCollaborateur))) return [];
  return db.select({ o: objectifs, c: { id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService } }).from(objectifs)
    .innerJoin(collaborateurs, eq(objectifs.idCollaborateur, collaborateurs.idCollaborateur)).where(cond.length ? and(...cond) : undefined).orderBy(asc(objectifs.echeance));
}

/* ============================== Matrice 9-box ============================== */

export async function definirPotentiel(db: Db, a: Acteur, idCollab: number, niveau: number): Promise<Res> {
  if (!estRH(a)) return echec("Seuls les RH attribuent le niveau de potentiel.");
  if (!Number.isInteger(niveau) || niveau < 1 || niveau > 3) return echec("Le potentiel doit être compris entre 1 et 3.");
  const [c] = await db.select({ id: collaborateurs.idCollaborateur, statut: collaborateurs.statut }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollab));
  if (!c || c.statut === "sorti") return echec("Collaborateur introuvable ou sorti des effectifs.");
  await db.insert(potentiels).values({ idCollaborateur: idCollab, niveau, idUtilisateur: a.idUtilisateur }).onConflictDoUpdate({ target: potentiels.idCollaborateur, set: { niveau, idUtilisateur: a.idUtilisateur, majLe: new Date() } });
  await audit(db, a, "potentiel_defini", idCollab, { niveau });
  return { ok: true };
}

/** Personnes positionnées (note du dernier entretien soumis ou signé + potentiel) et personnes non évaluables. RH et managers seulement. */
export async function matrice9Box(db: Db, a: Acteur, f: { service?: string } = {}) {
  if (a.role === "COLLABORATEUR") return null;
  const cond = [ne(collaborateurs.statut, "sorti")];
  if (f.service) cond.push(eq(collaborateurs.codeService, f.service));
  if (!estRH(a)) cond.push(eq(collaborateurs.idManager, a.idCollaborateur ?? -1));
  const gens = await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService, poste: collaborateurs.intitulePoste }).from(collaborateurs).where(and(...cond)).orderBy(asc(collaborateurs.nom));
  if (gens.length === 0) return { positionnes: [], nonEvalues: [] };
  const ids = gens.map((g) => g.id);
  const es = await db.select({ e: entretiensPerf, annee: campagnes.annee }).from(entretiensPerf).innerJoin(campagnes, eq(entretiensPerf.idCampagne, campagnes.id))
    .where(and(inArray(entretiensPerf.idCollaborateur, ids), inArray(entretiensPerf.statut, ["soumis", "signe"]))).orderBy(desc(campagnes.annee), desc(entretiensPerf.id));
  const pots = new Map((await db.select().from(potentiels).where(inArray(potentiels.idCollaborateur, ids))).map((p) => [p.idCollaborateur, p.niveau]));
  const positionnes: { id: number; prenom: string; nom: string; service: string; note: number; performance: number; potentiel: number }[] = [];
  const nonEvalues: { id: number; prenom: string; nom: string; raison: string }[] = [];
  for (const g of gens) {
    const dernier = es.find((x) => x.e.idCollaborateur === g.id && x.e.noteGlobale);
    const pot = pots.get(g.id);
    if (dernier && pot) positionnes.push({ id: g.id, prenom: g.prenom, nom: g.nom, service: g.service, note: dernier.e.noteGlobale!, performance: niveauPerformance(dernier.e.noteGlobale!), potentiel: pot });
    else nonEvalues.push({ id: g.id, prenom: g.prenom, nom: g.nom, raison: !dernier && !pot ? "Ni entretien ni potentiel" : !dernier ? "Pas d'entretien soumis" : "Potentiel non défini" });
  }
  return { positionnes, nonEvalues };
}

export async function potentielsDe(db: Db, ids: number[]) {
  if (ids.length === 0) return new Map<number, number>();
  return new Map((await db.select().from(potentiels).where(inArray(potentiels.idCollaborateur, ids))).map((p) => [p.idCollaborateur, p.niveau]));
}

/** Entretiens que l'acteur doit traiter : à conduire (manager) ou à signer (collaborateur). Sert au menu et à l'accueil. */
export async function entretiensATraiter(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return { aConduire: [] as VueEntretien[], aSigner: [] as VueEntretien[] };
  const l = (await listerEntretiens(db, { ...a, role: "COLLABORATEUR" }, {})).filter((x) => x.camp.statut === "Ouverte");
  return {
    aConduire: l.filter((x) => x.e.idManager === a.idCollaborateur && (x.e.statut === "brouillon" || x.e.statut === "en_cours")),
    aSigner: l.filter((x) => x.e.idCollaborateur === a.idCollaborateur && x.e.statut === "soumis"),
  };
}

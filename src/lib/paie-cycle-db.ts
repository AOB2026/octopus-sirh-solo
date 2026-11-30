import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, paieBulletins, paieCycleEtapes, paieDossiers, paiePeriodes, paieResultats, paieRetenues, paieVariablesHistorique, paieVariablesReg } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { getEntreprise } from "./parametres";
import { dernierJour, libelleMois, premierJour } from "./paie";
import type { ResultatReg } from "./paie-reglementaire";
import { calculerPeriode, getEntreprisePaie, lireVars, type Controle, type VariablesSaisie } from "./paie-reg-db";
import { apercuDsn, ecrituresComptables, type BulletinEtat, type EmployeurEtat } from "./paie-etats";
import { enregistrerAnomalies, syntheseAnomalies } from "./anomalies-paie-db";
import { contrePasser, egalites, empreinte, etapesCycle, totauxResultats, type FaitsCycle, type TotauxPaie } from "./paie-cycle";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const rh = (a: Acteur) => a.role === "RH_ADMIN";
const journal = (db: Db, a: Acteur, action: string, idPeriode: number, detail: object = {}) => db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action, objet: String(idPeriode), detail });
/** Variables comparables (sans la case « vérifié » ni le commentaire, qui ne changent pas la paie). */
const varsPaie = (v: VariablesSaisie) => { const { verifie: _v, commentaire: _c, ...reste } = v; return reste; };
export const SEUIL_ECART_M1 = 20; // % de variation du brut vs M-1 qui crée une alerte dans les contrôles

async function periodeComplete(db: Db, idPeriode: number) {
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return { erreur: "Période introuvable." } as const;
  if (p.moteur !== "complet") return { erreur: "Le cycle de paie détaillé concerne la paie complète." } as const;
  return { p } as const;
}

/* ───────────── Historique des variables ───────────── */

/** Trace une modification de variables (ancienne valeur conservée). Appelé par chaque chemin d'écriture des variables. */
export async function tracerVariables(db: Db, idPeriode: number, idCollaborateur: number, avant: VariablesSaisie | null, apres: VariablesSaisie, idUtilisateur: number | null, source = "saisie") {
  if (avant && empreinte(varsPaie(avant)) === empreinte(varsPaie(apres))) return;
  await db.insert(paieVariablesHistorique).values({ idPeriode, idCollaborateur, avant: avant ? varsPaie(avant) : null, apres: varsPaie(apres), source, idUtilisateur });
}
export async function historiqueVariables(db: Db, idPeriode: number, idCollaborateur?: number) {
  return db.select({ h: paieVariablesHistorique, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(paieVariablesHistorique)
    .innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieVariablesHistorique.idCollaborateur))
    .where(and(eq(paieVariablesHistorique.idPeriode, idPeriode), idCollaborateur ? eq(paieVariablesHistorique.idCollaborateur, idCollaborateur) : undefined))
    .orderBy(desc(paieVariablesHistorique.le), desc(paieVariablesHistorique.id)).limit(200);
}

/** Empreinte de l'ensemble des variables du mois (variables saisies + acomptes du mois). */
async function empreinteVariables(db: Db, p: typeof paiePeriodes.$inferSelect) {
  const vs = await db.select().from(paieVariablesReg).where(eq(paieVariablesReg.idPeriode, p.id)).orderBy(asc(paieVariablesReg.idCollaborateur));
  const ac = await db.select({ id: paieRetenues.idCollaborateur, m: paieRetenues.montantTotal, s: paieRetenues.statut }).from(paieRetenues)
    .where(and(eq(paieRetenues.type, "acompte"), eq(paieRetenues.dateDebut, premierJour(p.annee, p.mois)))).orderBy(asc(paieRetenues.id));
  const saisies = vs.map((v) => ({ id: v.idCollaborateur, v: varsPaie(lireVars(v)) })).filter((x) => empreinte(x.v) !== VIDE);
  return { empreinte: empreinte({ saisies, acomptes: ac.filter((x) => x.s !== "annulee") }), nb: new Set([...saisies.map((x) => x.id), ...ac.filter((x) => x.s !== "annulee").map((x) => x.id)]).size };
}
const VIDE = empreinte(varsPaie(lireVars(undefined)));

async function derniereTransmise(db: Db, idPeriode: number, etape: string) {
  const [e] = await db.select().from(paieCycleEtapes).where(and(eq(paieCycleEtapes.idPeriode, idPeriode), eq(paieCycleEtapes.etape, etape), eq(paieCycleEtapes.statut, "transmise"))).orderBy(desc(paieCycleEtapes.id)).limit(1);
  return e ?? null;
}
async function derniereEtape(db: Db, idPeriode: number, etape: string) {
  const [e] = await db.select().from(paieCycleEtapes).where(and(eq(paieCycleEtapes.idPeriode, idPeriode), eq(paieCycleEtapes.etape, etape))).orderBy(desc(paieCycleEtapes.id)).limit(1);
  return e ?? null;
}
export async function historiqueEtapes(db: Db, idPeriode: number, etape: string) {
  return db.select().from(paieCycleEtapes).where(and(eq(paieCycleEtapes.idPeriode, idPeriode), eq(paieCycleEtapes.etape, etape))).orderBy(desc(paieCycleEtapes.id));
}

/* ───────────── ① Variables ───────────── */

export async function validerVariables(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ nb: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const x = await periodeComplete(db, idPeriode);
  if ("erreur" in x) return echec(x.erreur!);
  if (x.p.statut !== "en_cours") return echec("Période clôturée.");
  const v = await empreinteVariables(db, x.p);
  const der = await derniereEtape(db, idPeriode, "variables");
  if (der?.empreinte === v.empreinte) return echec("Les variables sont déjà validées et n'ont pas changé.");
  await db.insert(paieCycleEtapes).values({ idPeriode, etape: "variables", version: (der?.version ?? 0) + 1, empreinte: v.empreinte, totaux: { salaries: v.nb }, idUtilisateur: a.idUtilisateur });
  await journal(db, a, "paie_variables_validees", idPeriode, { salaries: v.nb });
  return { ok: true, nb: v.nb };
}

/* ───────────── ② Lancement du calcul ───────────── */

/** Lance le moteur sur la période et enregistre les résultats (source unique de la suite du cycle). */
export async function lancerCalcul(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ calcules: number; modifies: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const x = await periodeComplete(db, idPeriode);
  if ("erreur" in x) return echec(x.erreur!);
  if (x.p.statut !== "en_cours") return echec("Période clôturée : les bulletins sont figés.");
  const v = await empreinteVariables(db, x.p), der = await derniereEtape(db, idPeriode, "variables");
  if (!der || der.empreinte !== v.empreinte) return echec("Validez d'abord les variables du mois (étape ①).");
  const calc = await calculerPeriode(db, idPeriode);
  if (!calc) return echec("Période introuvable.");
  const avant = new Map((await db.select().from(paieResultats).where(eq(paieResultats.idPeriode, idPeriode))).map((r) => [r.idCollaborateur, r]));
  let modifies = 0;
  for (const l of calc.lignes) {
    const e = empreinte(l.resultat), anc = avant.get(l.c.idCollaborateur);
    avant.delete(l.c.idCollaborateur);
    if (anc?.empreinte === e) continue;
    if (anc) modifies++;
    const val = { idPeriode, idCollaborateur: l.c.idCollaborateur, resultat: l.resultat, variables: varsPaie(l.variables), empreinte: e, calculeLe: new Date(), idUtilisateur: a.idUtilisateur };
    await db.insert(paieResultats).values(val).onConflictDoUpdate({ target: [paieResultats.idPeriode, paieResultats.idCollaborateur], set: val });
  }
  if (avant.size) await db.delete(paieResultats).where(and(eq(paieResultats.idPeriode, idPeriode), inArray(paieResultats.idCollaborateur, [...avant.keys()])));
  await journal(db, a, "paie_calcul_lance", idPeriode, { salaries: calc.lignes.length, modifies, retires: avant.size });
  return { ok: true, calcules: calc.lignes.length, modifies };
}

/** Résultats enregistrés, comparés au calcul actuel du moteur : à jour, modifiés après calcul (et pourquoi), manquants. */
export async function comparerAuCalcul(db: Db, idPeriode: number) {
  const calc = await calculerPeriode(db, idPeriode);
  const stock = new Map((await db.select().from(paieResultats).where(eq(paieResultats.idPeriode, idPeriode))).map((r) => [r.idCollaborateur, r]));
  const lignes = (calc?.lignes ?? []).map((l) => {
    const s = stock.get(l.c.idCollaborateur);
    const aJour = !!s && s.empreinte === empreinte(l.resultat);
    const parVariables = !!s && !aJour && empreinte(s.variables) !== empreinte(varsPaie(l.variables));
    return { l, stocke: s ?? null, etat: !s ? "manquant" as const : aJour ? "a_jour" as const : "modifie" as const, parVariables };
  });
  const ids = new Set(lignes.map((x) => x.l.c.idCollaborateur));
  return { calc, lignes, enTrop: [...stock.keys()].filter((id) => !ids.has(id)).length };
}

/* ───────────── Source unique : résultats de la période ───────────── */

/** Bulletins de la période pour Contrôles / DSN / Comptabilisation / DataLab : validés si clôturée, sinon résultats du calcul lancé. */
export async function resultatsPeriode(db: Db, idPeriode: number): Promise<{ source: "valides" | "calcul" | "aucun"; bulletins: BulletinEtat[]; empreinte: string } | null> {
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p || p.moteur !== "complet") return null;
  const valides = p.statut === "validee";
  const rows = valides
    ? (await db.select({ id: paieBulletins.idCollaborateur, r: paieBulletins.detail }).from(paieBulletins).where(and(eq(paieBulletins.idPeriode, idPeriode), eq(paieBulletins.moteur, "complet")))).filter((x) => x.r)
    : await db.select({ id: paieResultats.idCollaborateur, r: paieResultats.resultat, e: paieResultats.empreinte }).from(paieResultats).where(eq(paieResultats.idPeriode, idPeriode));
  if (!rows.length) return { source: "aucun", bulletins: [], empreinte: "" };
  const ids = rows.map((x) => x.id);
  const cs = new Map((await db.select().from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, ids))).map((c) => [c.idCollaborateur, c]));
  const ds = new Map((await db.select().from(paieDossiers).where(inArray(paieDossiers.idCollaborateur, ids))).map((d) => [d.idCollaborateur, d]));
  const bulletins = rows.map((x) => {
    const c = cs.get(x.id)!, d = ds.get(x.id);
    return { idCollaborateur: x.id, nom: c.nom, prenom: c.prenom, service: c.codeService, numeroSecu: d?.numeroSecu ?? "", iban: d?.iban ?? "", bic: d?.bic ?? "", modePaiement: d?.modePaiement ?? "virement",
      resultat: x.r as ResultatReg, soldeCp: Number(c.soldeCp), salaireMensuel: Math.round(Number(c.salaireBrutMensuel) * Number(c.tauxTempsTravail) * 100) / 100 } satisfies BulletinEtat;
  }).sort((x, y) => x.nom.localeCompare(y.nom) || x.prenom.localeCompare(y.prenom));
  return { source: valides ? "valides" : "calcul", bulletins, empreinte: empreinte(bulletins.map((b) => [b.idCollaborateur, b.resultat.totaux])) };
}

async function employeur(db: Db, p: typeof paiePeriodes.$inferSelect): Promise<EmployeurEtat> {
  const e = await getEntreprise(db), f = (p.parametres as { emp?: Awaited<ReturnType<typeof getEntreprisePaie>> } | null)?.emp ?? await getEntreprisePaie(db);
  return { nom: e.nom, siret: f.siret, ape: f.ape, urssaf: f.urssaf, idcc: f.idcc, ibanEntreprise: f.ibanEntreprise, bicEntreprise: f.bicEntreprise, jourPaiement: f.jourPaiement };
}

/* ───────────── ③ Contrôles ───────────── */

/** Relance les contrôles sur les résultats du calcul : contrôles du moteur + écart de brut supérieur à 20 % vs M-1. */
export async function lancerControles(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ nouvelles: number; disparues: number; ouvertes: number; ecarts: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const x = await periodeComplete(db, idPeriode);
  if ("erreur" in x) return echec(x.erreur!);
  if (x.p.statut !== "en_cours") return echec("Période clôturée.");
  const cmp = await comparerAuCalcul(db, idPeriode);
  if (cmp.lignes.some((l) => l.etat !== "a_jour") || cmp.enTrop) return echec("Le calcul n'est pas à jour : relancez le calcul (étape ②) avant les contrôles.");
  const brutM1 = await brutsPeriodePrecedente(db, x.p);
  let ecarts = 0;
  const lignes = cmp.lignes.map(({ l }) => {
    const prec = brutM1.get(l.c.idCollaborateur), brut = l.resultat.totaux.brut;
    const ctrl: Controle[] = [...l.controles];
    if (prec && prec > 0) {
      const pct = Math.round(((brut - prec) / prec) * 10000) / 100;
      if (Math.abs(pct) > SEUIL_ECART_M1) {
        ecarts++;
        ctrl.push({ niveau: "avertissement", code: "ECART_M1", message: `Écart de brut supérieur à ${SEUIL_ECART_M1} % vs M-1 (${pct > 0 ? "+" : ""}${String(pct).replace(".", ",")} %)`, detecte: `${brut.toFixed(2)} €`, attendu: `${prec.toFixed(2)} € (M-1)` });
      }
    }
    return { c: l.c, controles: ctrl };
  });
  const r = await enregistrerAnomalies(db, idPeriode, lignes, a.idUtilisateur);
  const res = await resultatsPeriode(db, idPeriode);
  const der = await derniereEtape(db, idPeriode, "controles");
  await db.insert(paieCycleEtapes).values({ idPeriode, etape: "controles", version: (der?.version ?? 0) + 1, empreinte: res!.empreinte, totaux: totauxResultats(res!.bulletins.map((b) => b.resultat)), contenu: { ...r, ecarts }, idUtilisateur: a.idUtilisateur });
  await journal(db, a, "paie_controles_lances", idPeriode, { ...r, ecarts });
  return { ok: true, ...r, ecarts };
}

/** Bruts de la période M-1 (bulletins validés ou, à défaut, résultats de calcul enregistrés). */
async function brutsPeriodePrecedente(db: Db, p: typeof paiePeriodes.$inferSelect): Promise<Map<number, number>> {
  const am = p.mois === 1 ? p.annee - 1 : p.annee, mm = p.mois === 1 ? 12 : p.mois - 1;
  const [prec] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, am), eq(paiePeriodes.mois, mm)));
  if (!prec) return new Map();
  if (prec.statut === "validee") return new Map((await db.select({ id: paieBulletins.idCollaborateur, b: paieBulletins.brutTotal }).from(paieBulletins).where(eq(paieBulletins.idPeriode, prec.id))).map((x) => [x.id, Number(x.b)]));
  return new Map((await db.select({ id: paieResultats.idCollaborateur, r: paieResultats.resultat }).from(paieResultats).where(eq(paieResultats.idPeriode, prec.id))).map((x) => [x.id, (x.r as ResultatReg).totaux.brut]));
}

/* ───────────── ④ DSN ───────────── */

export async function genererDsn(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ version: number; nature: string }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const etat = await etatCycle(db, idPeriode);
  if (!etat) return echec("Période introuvable.");
  if (etat.cloturee) return echec("Période clôturée : utilisez les états de fin de mois.");
  const ctrl = etat.etapes.find((e) => e.cle === "controles")!;
  if (ctrl.statut !== "termine") return echec(ctrl.statut === "en_cours" ? "Des anomalies bloquantes doivent être traitées avant de générer la DSN." : "Les contrôles doivent être relancés et terminés avant la DSN.");
  const res = (await resultatsPeriode(db, idPeriode))!;
  const der = await derniereEtape(db, idPeriode, "dsn");
  if (der && der.statut !== "remplacee" && der.empreinte === res.empreinte) return echec("La DSN est déjà à jour.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  const tr = await derniereTransmise(db, idPeriode, "dsn");
  const nature = tr ? "annule_remplace" : "normale";
  const texte = (tr ? `DSN ANNULE ET REMPLACE la version ${tr.version} transmise le ${tr.transmiseLe?.toLocaleDateString("fr-FR")} (la déclaration d'origine est conservée)\n` : "") + apercuDsn(res.bulletins, await employeur(db, p), p.annee, p.mois);
  const [n] = await db.insert(paieCycleEtapes).values({ idPeriode, etape: "dsn", version: (der?.version ?? 0) + 1, nature, empreinte: res.empreinte, totaux: totauxResultats(res.bulletins.map((b) => b.resultat)),
    contenu: { texte }, remplace: tr?.id ?? null, idUtilisateur: a.idUtilisateur }).returning();
  if (der && der.statut === "produite") await db.update(paieCycleEtapes).set({ statut: "remplacee" }).where(eq(paieCycleEtapes.id, der.id)); // version non transmise : simplement périmée
  await journal(db, a, "paie_dsn_generee", idPeriode, { version: n.version, nature });
  return { ok: true, version: n.version, nature };
}

export async function transmettreEtape(db: Db, a: Acteur, idPeriode: number, etape: "dsn" | "compta"): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const der = await derniereEtape(db, idPeriode, etape);
  if (!der || der.statut !== "produite") return echec(etape === "dsn" ? "Aucune DSN prête à transmettre." : "Aucune écriture prête à transmettre.");
  const etat = await etatCycle(db, idPeriode);
  const st = etat?.etapes.find((e) => e.cle === etape);
  if (st?.statut !== "en_cours") return echec("Les données de paie ont changé depuis la génération : recalculez, recontrôlez et régénérez avant de transmettre.");
  if (etape === "compta" && !etat!.faits.dsn.aJour) return echec("La DSN doit être à jour avant de transmettre les écritures.");
  // une version transmise antérieure est désormais remplacée (annule et remplace / contre-passation) : l'historique reste consultable
  await db.update(paieCycleEtapes).set({ statut: "remplacee" }).where(and(eq(paieCycleEtapes.idPeriode, idPeriode), eq(paieCycleEtapes.etape, etape), eq(paieCycleEtapes.statut, "transmise")));
  await db.update(paieCycleEtapes).set({ statut: "transmise", transmiseLe: new Date() }).where(eq(paieCycleEtapes.id, der.id));
  await journal(db, a, etape === "dsn" ? "paie_dsn_transmise" : "paie_compta_transmise", idPeriode, { version: der.version });
  return { ok: true };
}

/* ───────────── ⑤ Comptabilisation ───────────── */

export type ContenuCompta = { ecritures: ReturnType<typeof ecrituresComptables>["ecritures"]; contrePassation: ReturnType<typeof ecrituresComptables>["ecritures"]; totalDebit: number; totalCredit: number; equilibre: boolean };
export const soldesComptes = (ecr: { compte: string; debit: number; credit: number }[]) => {
  const s = (c: string, sens: "d" | "c") => Math.round(ecr.filter((e) => e.compte === c).reduce((t, e) => t + (sens === "d" ? e.debit - e.credit : e.credit - e.debit), 0) * 100) / 100;
  return { c641100: s("641100", "d"), c442100: s("442100", "c"), c421000: s("421000", "c") };
};

export async function genererCompta(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ version: number; nature: string }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const etat = await etatCycle(db, idPeriode);
  if (!etat) return echec("Période introuvable.");
  if (etat.cloturee) return echec("Période clôturée : utilisez les états de fin de mois.");
  const dsn = etat.etapes.find((e) => e.cle === "dsn")!;
  if (dsn.statut !== "termine" && dsn.statut !== "en_cours") return echec("La DSN doit être générée et à jour avant la comptabilisation.");
  const res = (await resultatsPeriode(db, idPeriode))!;
  const der = await derniereEtape(db, idPeriode, "compta");
  if (der && der.statut !== "remplacee" && der.empreinte === res.empreinte) return echec("Les écritures sont déjà à jour.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  const e = ecrituresComptables(res.bulletins, dernierJour(p.annee, p.mois), libelleMois(p.annee, p.mois));
  const tr = await derniereTransmise(db, idPeriode, "compta");
  const nature = tr ? "contre_passation" : "normale";
  const contrePassation = tr ? contrePasser((tr.contenu as ContenuCompta).ecritures) : [];
  const contenu: ContenuCompta = { ecritures: e.ecritures, contrePassation, totalDebit: e.totalDebit, totalCredit: e.totalCredit, equilibre: e.equilibre };
  const [n] = await db.insert(paieCycleEtapes).values({ idPeriode, etape: "compta", version: (der?.version ?? 0) + 1, nature, empreinte: res.empreinte, totaux: soldesComptes(e.ecritures), contenu, remplace: tr?.id ?? null, idUtilisateur: a.idUtilisateur }).returning();
  if (der && der.statut === "produite") await db.update(paieCycleEtapes).set({ statut: "remplacee" }).where(eq(paieCycleEtapes.id, der.id));
  await journal(db, a, "paie_compta_generee", idPeriode, { version: n.version, nature });
  return { ok: true, version: n.version, nature };
}

/* ───────────── État du cycle (bandeau, indicateur global) ───────────── */

export async function etatCycle(db: Db, idPeriode: number) {
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p || p.moteur !== "complet") return null;
  const cloturee = p.statut === "validee";
  const [vDer, cDer, dDer, kDer] = await Promise.all(["variables", "controles", "dsn", "compta"].map((e) => derniereEtape(db, idPeriode, e)));
  const v = cloturee ? { empreinte: vDer?.empreinte ?? "", nb: 0 } : await empreinteVariables(db, p);
  const cmp = cloturee ? null : await comparerAuCalcul(db, idPeriode);
  const res = await resultatsPeriode(db, idPeriode);
  const anomalies = await syntheseAnomalies(db, idPeriode);
  // une étape n'est « à jour » que si elle porte sur les résultats actuels ET que ces résultats correspondent au calcul actuel du moteur
  const calcAJour = cloturee || (!!cmp && cmp.lignes.length > 0 && cmp.lignes.every((l) => l.etat === "a_jour") && cmp.enTrop === 0);
  const ok = (e: typeof dDer) => calcAJour && !!e && e.statut !== "remplacee" && e.empreinte === res?.empreinte;
  const transmiseObs = async (etape: string, der: typeof dDer) => !!der && !ok(der) && !!(await derniereTransmise(db, idPeriode, etape));
  const faits: FaitsCycle = {
    idPeriode, cloturee,
    variables: { validees: !!vDer && vDer.empreinte === v.empreinte, modifieesDepuis: !!vDer && vDer.empreinte !== v.empreinte, nbSaisies: (vDer?.totaux as { salaries?: number } | null)?.salaries ?? v.nb },
    calcul: { lance: (cmp?.lignes.some((l) => l.stocke) ?? false) || cloturee, effectif: res?.bulletins.length ?? 0, obsoletes: cmp?.lignes.filter((l) => l.etat === "modifie").length ?? 0,
      manquants: (cmp?.lignes.filter((l) => l.etat === "manquant").length ?? 0) + (cmp?.enTrop ?? 0), parVariables: cmp?.lignes.filter((l) => l.parVariables).length ?? 0 },
    controles: { lances: !!cDer, aJour: ok(cDer), bloquantes: anomalies.bloquant, alertes: anomalies.alerte },
    dsn: { produite: !!dDer, aJour: ok(dDer), transmise: dDer?.statut === "transmise", transmiseObsolete: await transmiseObs("dsn", dDer), version: dDer?.version ?? 0 },
    compta: { produite: !!kDer, aJour: ok(kDer), transmise: kDer?.statut === "transmise", transmiseObsolete: await transmiseObs("compta", kDer), version: kDer?.version ?? 0 },
  };
  const totCalcul = calcAJour && res && res.bulletins.length ? totauxResultats(res.bulletins.map((b) => b.resultat)) : null;
  const eg = egalites(totCalcul, ok(cDer) ? cDer!.totaux as TotauxPaie : null, ok(dDer) ? dDer!.totaux as TotauxPaie : null, ok(kDer) ? kDer!.totaux as { c641100: number; c442100: number; c421000: number } : null);
  return { periode: p, cloturee, libelle: libelleMois(p.annee, p.mois), ...etapesCycle(faits), faits, totaux: totCalcul, egalites: eg, comparaison: cmp };
}

/** Période active commune au module Paie : paramètre d'URL, sinon période mémorisée, sinon période du mois de référence, sinon la plus récente. */
export async function periodeActive(db: Db, demandee: string | undefined, memorisee: string | undefined, ref: string) {
  const ps = await db.select().from(paiePeriodes).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois));
  const parId = (x?: string) => (x && /^\d+$/.test(x) ? ps.find((p) => p.id === Number(x)) : undefined);
  const [a, m] = ref.split("-").map(Number);
  return { periode: parId(demandee) ?? parId(memorisee) ?? ps.find((p) => p.annee === a && p.mois === m && p.moteur === "complet") ?? ps.find((p) => p.moteur === "complet") ?? ps[0] ?? null, periodes: ps };
}

import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, documents, journalAudit, paieBulletins, paiePeriodes, paieVariables, parametres } from "@/db/schema";
import { compterJoursOuvres, joursOuvresDansBornes } from "./gta";
import type { Acteur, Resultat } from "./gta-db";
import { getEntreprise } from "./parametres";
import { calculerBulletin, dernierJour, libelleMois, premierJour, PARAM_PAIE_DEFAUT, VARIABLES_VIDES, verifierParametres, type Ligne, type ParamPaie, type VariablesMois } from "./paie";
import { genererBulletinPdf } from "./bulletin-pdf";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const N = (v: unknown) => Number(v);
const rh = (a: Acteur) => a.role === "RH_ADMIN";
const CLE_PARAM = "paie_parametres";

// ───────────── Paramètres globaux ─────────────
export async function getParamPaie(db: Db): Promise<ParamPaie> {
  const [p] = await db.select().from(parametres).where(eq(parametres.cle, CLE_PARAM));
  if (!p) return PARAM_PAIE_DEFAUT;
  try { return { ...PARAM_PAIE_DEFAUT, ...JSON.parse(p.valeur) }; } catch { return PARAM_PAIE_DEFAUT; }
}
export async function setParamPaie(db: Db, a: Acteur, p: ParamPaie): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const err = verifierParametres(p);
  if (err.length) return echec(err.join(" "));
  const v = JSON.stringify({ ...p, paliersAnciennete: [...p.paliersAnciennete].sort((x, y) => x.annees - y.annees) });
  await db.insert(parametres).values({ cle: CLE_PARAM, valeur: v, description: "Paramètres globaux de la paie simulée" }).onConflictDoUpdate({ target: parametres.cle, set: { valeur: v } });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_parametres_modifies", detail: p });
  return { ok: true };
}

// ───────────── Périodes ─────────────
/** Personnes payées sur le mois : pas de freelance (facturé, pas salarié), en poste, sous contrat sur le mois. */
export async function personnesPayables(db: Db, annee: number, mois: number) {
  return db.select().from(collaborateurs).where(and(
    ne(collaborateurs.typeContrat, "Freelance"), eq(collaborateurs.statut, "en_poste"),
    lte(collaborateurs.dateEmbauche, dernierJour(annee, mois)),
    or(isNull(collaborateurs.dateFinContrat), gte(collaborateurs.dateFinContrat, premierJour(annee, mois))),
  )).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
}

export async function ouvrirPeriode(db: Db, a: Acteur, annee: number, mois: number, moteur: "simplifie" | "complet" = "simplifie"): Promise<Resultat<{ id: number }>> {
  if (!rh(a)) return echec("Seuls les RH peuvent ouvrir une période de paie.");
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100 || !Number.isInteger(mois) || mois < 1 || mois > 12) return echec("Mois ou année invalide.");
  const [ex] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, annee), eq(paiePeriodes.mois, mois)));
  if (ex) return echec(`La période ${libelleMois(annee, mois)} existe déjà (${ex.statut === "validee" ? "validée" : "en cours"}).`);
  const [c] = await db.insert(paiePeriodes).values({ annee, mois, moteur }).returning({ id: paiePeriodes.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_periode_ouverte", objet: String(c.id), detail: { annee, mois, moteur } });
  return { ok: true, id: c.id };
}

export const listerPeriodes = (db: Db) => db.select().from(paiePeriodes).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois));

const lireVars = (v?: typeof paieVariables.$inferSelect): VariablesMois =>
  v ? { hsNombre: N(v.hsNombre), hsMajoration: N(v.hsMajoration), primeMontant: N(v.primeMontant), primeLibelle: v.primeLibelle ?? "", absNonRemJours: N(v.absNonRemJours) } : { ...VARIABLES_VIDES };

/** Tableau de préparation : une ligne par personne payable, avec ses variables. */
export async function preparation(db: Db, idPeriode: number) {
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return null;
  const vars = await db.select().from(paieVariables).where(eq(paieVariables.idPeriode, idPeriode));
  const parId = new Map(vars.map((v) => [v.idCollaborateur, v]));
  const personnes = await personnesPayables(db, p.annee, p.mois);
  return { periode: p, lignes: personnes.map((c) => ({ c, variables: lireVars(parId.get(c.idCollaborateur)) })) };
}

export async function enregistrerVariables(db: Db, a: Acteur, idPeriode: number, idCollaborateur: number, v: VariablesMois): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return echec("Période introuvable.");
  if (p.statut !== "en_cours") return echec("Cette période est validée : les variables ne sont plus modifiables.");
  if (p.moteur === "complet") return echec("Cette période utilise la paie complète : saisir les variables par agent.");
  const payables = await personnesPayables(db, p.annee, p.mois);
  if (!payables.some((c) => c.idCollaborateur === idCollaborateur)) return echec("Ce collaborateur n'est pas payé sur cette période.");
  const dans = (x: number, min: number, max: number) => Number.isFinite(x) && x >= min && x <= max;
  const jo = compterJoursOuvres(premierJour(p.annee, p.mois), dernierJour(p.annee, p.mois));
  if (!dans(v.hsNombre, 0, 200)) return echec("Heures supplémentaires : entre 0 et 200.");
  if (!dans(v.hsMajoration, 0, 200)) return echec("Majoration des heures supplémentaires : entre 0 et 200 %.");
  if (!dans(v.primeMontant, 0, 1_000_000)) return echec("Montant de la prime : positif et raisonnable attendu.");
  if (!dans(v.absNonRemJours, 0, jo)) return echec(`Jours d'absence non rémunérée : entre 0 et ${jo} (jours ouvrés du mois).`);
  if (v.primeMontant > 0 && !v.primeLibelle.trim()) return echec("Un libellé est obligatoire pour une prime ponctuelle.");
  const val = { idPeriode, idCollaborateur, hsNombre: String(v.hsNombre), hsMajoration: String(v.hsMajoration), primeMontant: String(v.primeMontant), primeLibelle: v.primeLibelle.trim().slice(0, 80) || null, absNonRemJours: String(v.absNonRemJours) };
  await db.insert(paieVariables).values(val).onConflictDoUpdate({ target: [paieVariables.idPeriode, paieVariables.idCollaborateur], set: val });
  return { ok: true };
}

/** Importe depuis la GTA les jours d'absence non rémunérée validés sur le mois. Remplace la valeur saisie pour les personnes concernées. */
export async function importerAbsencesGta(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ personnes: number; jours: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return echec("Période introuvable.");
  if (p.statut !== "en_cours") return echec("Cette période est validée.");
  if (p.moteur === "complet") return echec("Cette période utilise la paie complète.");
  const debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
  const payables = new Set((await personnesPayables(db, p.annee, p.mois)).map((c) => c.idCollaborateur));
  const dem = await db.select().from(demandesAbsence).where(and(eq(demandesAbsence.type, "Absence non rémunérée"), eq(demandesAbsence.statut, "validee"), lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debut)));
  const total = new Map<number, number>();
  for (const d of dem) if (payables.has(d.idCollaborateur)) total.set(d.idCollaborateur, (total.get(d.idCollaborateur) ?? 0) + joursOuvresDansBornes(d.dateDebut, d.dateFin, debut, fin));
  let jours = 0;
  for (const [id, j] of total) {
    jours += j;
    await db.insert(paieVariables).values({ idPeriode, idCollaborateur: id, absNonRemJours: String(j) })
      .onConflictDoUpdate({ target: [paieVariables.idPeriode, paieVariables.idCollaborateur], set: { absNonRemJours: String(j) } });
  }
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_import_gta", objet: String(idPeriode), detail: { personnes: total.size, jours } });
  return { ok: true, personnes: total.size, jours };
}

// ───────────── Validation : calcul, bulletins PDF, archivage ─────────────
export async function validerPeriode(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ bulletins: number }>> {
  if (!rh(a)) return echec("Seuls les RH peuvent valider une période de paie.");
  const param = await getParamPaie(db);
  const entreprise = await getEntreprise(db);
  try {
    return await db.transaction(async (tx) => {
      // Verrou : une seule validation possible, même si deux personnes cliquent en même temps.
      const pris = await tx.update(paiePeriodes).set({ statut: "validee", valideeLe: new Date(), parametres: param }).where(and(eq(paiePeriodes.id, idPeriode), eq(paiePeriodes.statut, "en_cours"))).returning();
      if (!pris.length) throw new Erreur("Période introuvable ou déjà validée.");
      const p = pris[0];
      if (p.moteur === "complet") throw new Erreur("Cette période utilise la paie complète.");
      const debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
      const jo = compterJoursOuvres(debut, fin);
      const personnes = await personnesPayables(tx as unknown as Db, p.annee, p.mois);
      if (!personnes.length) throw new Erreur("Aucun collaborateur à payer sur cette période.");
      const vars = await tx.select().from(paieVariables).where(eq(paieVariables.idPeriode, idPeriode));
      const parId = new Map(vars.map((v) => [v.idCollaborateur, v]));
      for (const c of personnes) {
        const r = calculerBulletin({ salaireBrutMensuel: N(c.salaireBrutMensuel), tauxTemps: N(c.tauxTempsTravail), dateEmbauche: c.dateEmbauche, finPeriode: fin, joursOuvresMois: jo, variables: lireVars(parId.get(c.idCollaborateur)) }, param);
        const pdf = await genererBulletinPdf({
          libellePeriode: libelleMois(p.annee, p.mois), debut, fin, idCollaborateur: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste,
          classification: c.niveauClassification, typeContrat: c.typeContrat, service: c.codeService, dateEmbauche: c.dateEmbauche, lignes: r.lignes,
          brutTotal: r.brutTotal, netAPayer: r.netAPayer, cotisationsPatronales: r.cotisationsPatronales, coutEmployeur: r.coutEmployeur,
        }, entreprise);
        const contenu = Buffer.from(pdf);
        const [doc] = await tx.insert(documents).values({
          idCollaborateur: c.idCollaborateur, categorie: "Bulletin de paie", nomFichier: `Bulletin ${p.annee}-${String(p.mois).padStart(2, "0")} - ${c.prenom} ${c.nom}.pdf`.replace(/[\\/"]/g, "_"),
          typeMime: "application/pdf", tailleOctets: contenu.length, contenu, genere: true, idDeposant: a.idUtilisateur,
        }).returning({ id: documents.id });
        await tx.insert(paieBulletins).values({
          idPeriode, idCollaborateur: c.idCollaborateur, codeService: c.codeService, classification: c.niveauClassification, lignes: r.lignes,
          brutTotal: String(r.brutTotal), cotisationsSalariales: String(r.cotisationsSalariales), mutuelle: String(r.mutuelle), netAPayer: String(r.netAPayer),
          cotisationsPatronales: String(r.cotisationsPatronales), coutEmployeur: String(r.coutEmployeur), idDocument: doc.id,
        });
      }
      await tx.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_periode_validee", objet: String(idPeriode), detail: { bulletins: personnes.length } });
      return { ok: true as const, bulletins: personnes.length };
    });
  } catch (e) {
    if (e instanceof Erreur) return echec(e.message);
    throw e;
  }
}
class Erreur extends Error {}

// ───────────── Historique individuel ─────────────
export type BulletinResume = { id: number; annee: number; mois: number; brut: number; net: number; idDocument: number | null; moteur?: string };

/** 12 derniers bulletins d'une personne : RH, ou la personne elle-même (jamais son manager). */
export async function bulletinsDe(db: Db, a: Acteur, idCollaborateur: number, n = 12): Promise<BulletinResume[]> {
  if (!(rh(a) || a.idCollaborateur === idCollaborateur)) return [];
  const l = await db.select({ id: paieBulletins.id, annee: paiePeriodes.annee, mois: paiePeriodes.mois, brut: paieBulletins.brutTotal, net: paieBulletins.netAPayer, idDocument: paieBulletins.idDocument, moteur: paieBulletins.moteur })
    .from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
    .where(eq(paieBulletins.idCollaborateur, idCollaborateur)).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)).limit(n);
  return l.map((x) => ({ ...x, brut: N(x.brut), net: N(x.net) }));
}

// ───────────── Masse salariale ─────────────
const arr = (x: number) => Math.round(x * 100) / 100;
const moy = (t: number, n: number) => (n ? arr(t / n) : 0);
export type Groupe = { cle: string; effectif: number; brut: number; cout: number; moyenneBrut: number };

export async function masseSalariale(db: Db, a: Acteur, annee: number, mois: number) {
  if (!rh(a)) return null;
  const [p] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, annee), eq(paiePeriodes.mois, mois), eq(paiePeriodes.statut, "validee")));
  if (!p) return null;
  const synth = async (idPeriode: number) => {
    const b = await db.select().from(paieBulletins).where(eq(paieBulletins.idPeriode, idPeriode));
    return { b, brut: arr(b.reduce((s, x) => s + N(x.brutTotal), 0)), cout: arr(b.reduce((s, x) => s + N(x.coutEmployeur), 0)), net: arr(b.reduce((s, x) => s + N(x.netAPayer), 0)) };
  };
  const cur = await synth(p.id);
  const grouper = (cle: (x: (typeof cur.b)[number]) => string): Groupe[] => {
    const m = new Map<string, { n: number; brut: number; cout: number }>();
    for (const x of cur.b) { const k = cle(x), g = m.get(k) ?? { n: 0, brut: 0, cout: 0 }; g.n++; g.brut += N(x.brutTotal); g.cout += N(x.coutEmployeur); m.set(k, g); }
    return [...m].map(([k, g]) => ({ cle: k, effectif: g.n, brut: arr(g.brut), cout: arr(g.cout), moyenneBrut: moy(g.brut, g.n) })).sort((x, y) => y.brut - x.brut);
  };
  const prevA = mois === 1 ? annee - 1 : annee, prevM = mois === 1 ? 12 : mois - 1;
  const [pp] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, prevA), eq(paiePeriodes.mois, prevM), eq(paiePeriodes.statut, "validee")));
  const prec = pp ? await synth(pp.id) : null;
  const variation = (x: number, y: number | undefined) => (y ? arr(((x - y) / y) * 100) : null);

  // série des 12 derniers mois jusqu'au mois choisi (les mois non validés sont absents, pas à zéro)
  const serie: { annee: number; mois: number; brut: number; cout: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const t = annee * 12 + (mois - 1) - i, aa = Math.floor(t / 12), mm = (t % 12) + 1;
    const [q] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, aa), eq(paiePeriodes.mois, mm), eq(paiePeriodes.statut, "validee")));
    if (q) { const s = await synth(q.id); serie.push({ annee: aa, mois: mm, brut: s.brut, cout: s.cout }); } else serie.push({ annee: aa, mois: mm, brut: 0, cout: 0 });
  }
  return {
    annee, mois, effectif: cur.b.length, brut: cur.brut, cout: cur.cout, net: cur.net,
    parService: grouper((x) => x.codeService), parClassification: grouper((x) => x.classification).sort((x, y) => y.moyenneBrut - x.moyenneBrut),
    precedent: prec ? { annee: prevA, mois: prevM, brut: prec.brut, cout: prec.cout, variationBrut: variation(cur.brut, prec.brut), variationCout: variation(cur.cout, prec.cout) } : null,
    serie,
  };
}

const neutre = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const csvTxt = (s: string) => { const t = neutre(s); return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const csvNum = (n: number) => n.toFixed(2).replace(".", ",");

/** CSV de la masse salariale du mois : séparateur « ; », virgule décimale, UTF-8 avec BOM, ouvrable directement dans Excel. */
export async function exportMasseCsv(db: Db, a: Acteur, annee: number, mois: number): Promise<string | null> {
  if (!rh(a)) return null;
  const [p] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, annee), eq(paiePeriodes.mois, mois), eq(paiePeriodes.statut, "validee")));
  if (!p) return null;
  const l = await db.select({ b: paieBulletins, nom: collaborateurs.nom, prenom: collaborateurs.prenom, contrat: collaborateurs.typeContrat })
    .from(paieBulletins).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieBulletins.idCollaborateur)).where(eq(paieBulletins.idPeriode, p.id)).orderBy(asc(paieBulletins.codeService), asc(collaborateurs.nom));
  const per = `${annee}-${String(mois).padStart(2, "0")}`;
  const lignes = ["periode;matricule;nom;prenom;service;classification;type_contrat;brut_total;cotisations_salariales;mutuelle;net_a_payer;cotisations_patronales;cout_employeur"];
  for (const x of l) lignes.push([per, x.b.idCollaborateur, csvTxt(x.nom), csvTxt(x.prenom), csvTxt(x.b.codeService), csvTxt(x.b.classification), x.contrat,
    csvNum(N(x.b.brutTotal)), csvNum(N(x.b.cotisationsSalariales)), csvNum(N(x.b.mutuelle)), csvNum(N(x.b.netAPayer)), csvNum(N(x.b.cotisationsPatronales)), csvNum(N(x.b.coutEmployeur))].join(";"));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_export_csv", objet: per });
  return "﻿" + lignes.join("\r\n") + "\r\n";
}

export type { Ligne };
export { inArray };

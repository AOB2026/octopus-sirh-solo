import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { datalabExecutions, datalabRequetes, demandesAbsence, journalAudit, paieAnomalies, paieBulletins, paiePeriodes, paieRectifications, paieVariablesReg, collaborateurs, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat as Res } from "./gta-db";
import { joursOuvresDansBornes } from "./gta";
import { dernierJour, premierJour } from "./paie";
import { calculerPeriode, getParamReg, type LigneAgent } from "./paie-reg-db";
import type { ParamReg, ResultatReg, VariableLigne } from "./paie-reglementaire";
import { executer, verifierDefinition, vue, type Definition, type Ligne, type Resultat } from "./datalab";

/**
 * DataLab Paie (lot 36) : construction des vues autorisées (lecture seule), exécution journalisée, requêtes enregistrées.
 * Réservé aux RH. Les coordonnées bancaires et le NIR ne sont jamais exposés (seulement « IBAN renseigné : oui/non »).
 */
const echec = (erreur: string) => ({ ok: false as const, erreur });
const rh = (a: Acteur) => a.role === "RH_ADMIN";
const N = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;
const cle = (annee: number, mois: number) => `${annee}-${String(mois).padStart(2, "0")}`;

type Contexte = { periode: typeof paiePeriodes.$inferSelect; lignes: (LigneAgent & { valide: boolean })[]; heuresLegales: number };
/** Lignes de paie d'une période : bulletins figés si validée, calcul provisoire sinon. */
async function lignesPeriode(db: Db, id: number, cache: Map<number, Contexte | null>): Promise<Contexte | null> {
  if (cache.has(id)) return cache.get(id)!;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, id));
  if (!p || p.moteur !== "complet") { cache.set(id, null); return null; }
  const valide = p.statut === "validee";
  const fige = valide ? ((p.parametres as { param?: ParamReg } | null)?.param) : undefined;
  const param = fige ?? await getParamReg(db);
  const calc = await calculerPeriode(db, id, param);
  if (!calc) { cache.set(id, null); return null; }
  let lignes = calc.lignes.map((l) => ({ ...l, valide }));
  if (valide) {
    const bs = new Map((await db.select({ id: paieBulletins.idCollaborateur, detail: paieBulletins.detail }).from(paieBulletins).where(eq(paieBulletins.idPeriode, id))).map((b) => [b.id, b.detail as ResultatReg]));
    lignes = lignes.filter((l) => bs.has(l.c.idCollaborateur)).map((l) => ({ ...l, resultat: bs.get(l.c.idCollaborateur) ?? l.resultat }));
  }
  const ctx = { periode: p, lignes, heuresLegales: param.heuresLegales };
  cache.set(id, ctx);
  return ctx;
}

const base = (p: typeof paiePeriodes.$inferSelect, l: LigneAgent) => ({ periode: cle(p.annee, p.mois), matricule: l.c.idCollaborateur, nom: l.c.nom, prenom: l.c.prenom, service: l.c.codeService });
const primesDe = (lignes: VariableLigne[]) => r2(lignes.filter((x) => x.nature === "gain_soumis").reduce((s, x) => s + x.montant, 0));

/** Construit les lignes d'une vue autorisée pour les périodes demandées. */
export async function construireVue(db: Db, a: Acteur, idVue: string, periodes: number[]): Promise<Ligne[] | null> {
  if (!rh(a) || !vue(idVue)) return null;
  const cache = new Map<number, Contexte | null>();
  const toutes = await db.select().from(paiePeriodes).where(eq(paiePeriodes.moteur, "complet")).orderBy(asc(paiePeriodes.annee), asc(paiePeriodes.mois));
  const parCle = new Map(toutes.map((p) => [cle(p.annee, p.mois), p]));
  const out: Ligne[] = [];
  for (const id of periodes) {
    const ctx = await lignesPeriode(db, id, cache);
    if (!ctx) continue;
    const { periode: p, lignes } = ctx, debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
    if (idVue === "vw_payroll_employee") {
      for (const l of lignes) {
        const modif = l.dossierModifieLe ? l.dossierModifieLe.toISOString().slice(0, 10) : null;
        out.push({ ...base(p, l), classification: l.c.niveauClassification, categorie: l.categorie, type_contrat: l.c.typeContrat, taux_temps: N(l.c.tauxTempsTravail), salaire_contractuel: N(l.c.salaireBrutMensuel),
          date_entree: l.c.dateEmbauche, date_sortie: l.c.dateSortie ?? null, cycle: l.cycle,
          mode_paiement: l.dossier?.modePaiement ?? "virement", iban_renseigne: l.dossier?.iban ? "oui" : "non", dossier_modifie_le: modif,
          jours_avant_fin_mois: modif ? Math.round((Date.parse(fin) - Date.parse(modif)) / 86400000) : null });
      }
    } else if (idVue === "vw_payroll_result") {
      const prec = async (an: number, mo: number) => { const pp = parCle.get(cle(an, mo)); return pp && pp.statut === "validee" ? await lignesPeriode(db, pp.id, cache) : null; };
      const pm = p.mois === 1 ? await prec(p.annee - 1, 12) : await prec(p.annee, p.mois - 1), pa = await prec(p.annee - 1, p.mois);
      // primes des 6 mois précédents (périodes validées)
      const ids6 = toutes.filter((x) => x.statut === "validee" && (x.annee * 12 + x.mois) < (p.annee * 12 + p.mois) && (x.annee * 12 + x.mois) >= (p.annee * 12 + p.mois - 6)).map((x) => x.id);
      const vars6 = ids6.length ? await db.select({ id: paieVariablesReg.idCollaborateur, lignes: paieVariablesReg.lignes }).from(paieVariablesReg).where(inArray(paieVariablesReg.idPeriode, ids6)) : [];
      const somme6 = new Map<number, number>();
      for (const v of vars6) somme6.set(v.id, (somme6.get(v.id) ?? 0) + primesDe(v.lignes as VariableLigne[]));
      const vers = (pl: LigneAgent | undefined) => (pl ? { brut: pl.resultat.totaux.brut, net_a_payer: pl.resultat.totaux.netAPayer, net_imposable: pl.resultat.totaux.netImposable, cout_employeur: pl.resultat.totaux.coutEmployeur, primes: primesDe(pl.variables.lignes), heures: pl.resultat.totaux.heures } : null);
      for (const l of lignes) {
        const t = l.resultat.totaux, b = l.resultat.remuneration.find((x) => x.code === "BASE"), tps = N(l.c.tauxTempsTravail);
        out.push({ ...base(p, l), statut_periode: l.valide ? "validée" : "en cours", debut_periode: debut, fin_periode: fin, classification: l.c.niveauClassification, categorie: l.categorie,
          brut: t.brut, net_imposable: t.netImposable, net_a_payer: t.netAPayer, pas: t.pas, cotisations_salariales: t.cotisationsSalariales, cotisations_patronales: t.cotisationsPatronales, cout_employeur: t.coutEmployeur, heures: t.heures,
          prorata: b && b.quantite !== null && tps > 0 ? r2(b.quantite / (ctx.heuresLegales * Math.min(1, tps))) : null,
          primes: primesDe(l.variables.lignes), moyenne_primes_6m: ids6.length ? r2((somme6.get(l.c.idCollaborateur) ?? 0) / ids6.length) : null,
          salaire_contractuel: N(l.c.salaireBrutMensuel), minimum_legal: l.minima.legal, minimum_conventionnel: l.minima.conventionnel?.valeur ?? null,
          date_entree: l.c.dateEmbauche, date_sortie: l.c.dateSortie ?? null, mode_paiement: l.dossier?.modePaiement ?? "virement", iban_renseigne: l.dossier?.iban ? "oui" : "non",
          dossier_modifie_le: l.dossierModifieLe ? l.dossierModifieLe.toISOString().slice(0, 10) : null,
          _prec: vers(pm?.lignes.find((x) => x.c.idCollaborateur === l.c.idCollaborateur)), _precAn: vers(pa?.lignes.find((x) => x.c.idCollaborateur === l.c.idCollaborateur)) });
      }
    } else if (idVue === "vw_payroll_variable") {
      for (const l of lignes) {
        const v = l.variables, vus = new Set<string>(); let doublons = 0;
        for (const x of v.lignes) { const k = `${x.nature}|${x.libelle.trim().toLowerCase()}|${x.montant}`; if (vus.has(k)) doublons++; vus.add(k); }
        const rappel = v.lignes.some((x) => /rappel|r[ée]gularisation|r[ée]troactif/i.test(x.libelle));
        out.push({ ...base(p, l), hs25: v.hs25, hs50: v.hs50, hc10: v.hc10, hc25: v.hc25, heures_variables: r2(v.hs25 + v.hs50 + v.hc10 + v.hc25), abs_non_remuneree: v.absNonRemJours, maladie_jours: v.maladie.joursOuvres,
          nb_lignes: v.lignes.length, total_gains: r2(v.lignes.filter((x) => x.nature.startsWith("gain") || x.nature === "avantage_nature").reduce((s, x) => s + x.montant, 0)),
          total_retenues: r2(v.lignes.filter((x) => x.nature.startsWith("retenue")).reduce((s, x) => s + x.montant, 0)), nb_doublons: doublons,
          rappel_sans_commentaire: rappel && !v.commentaire.trim() ? "oui" : "non", verifie: v.verifie ? "oui" : "non", commentaire: v.commentaire || null });
      }
    } else if (idVue === "vw_payroll_absence") {
      const ids = lignes.map((l) => l.c.idCollaborateur);
      const abs = ids.length ? await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.idCollaborateur, ids), eq(demandesAbsence.statut, "validee"))) : [];
      for (const l of lignes) {
        const mes = abs.filter((x) => x.idCollaborateur === l.c.idCollaborateur && x.dateDebut <= fin && x.dateFin >= debut);
        const j = (f: (t: string) => boolean) => mes.filter((x) => f(x.type)).reduce((s, x) => s + (x.dateDebut === x.dateFin && N(x.jours) === 0.5 ? 0.5 : joursOuvresDansBornes(x.dateDebut, x.dateFin, debut, fin)), 0);
        const gNr = j((t) => t === "Absence non rémunérée"), gMal = j((t) => t === "Maladie"), gCp = j((t) => t === "CP" || t === "RTT");
        out.push({ ...base(p, l), jours_gta_non_remunere: gNr, jours_gta_maladie: gMal, jours_gta_conges: gCp, jours_paie_non_remunere: l.variables.absNonRemJours, jours_paie_maladie: l.variables.maladie.joursOuvres,
          ecart_non_remunere: r2(gNr - l.variables.absNonRemJours), ecart_maladie: r2(gMal - l.variables.maladie.joursOuvres) });
      }
    } else if (idVue === "vw_payroll_contribution") {
      for (const l of lignes) for (const x of l.resultat.cotisations) out.push({ ...base(p, l), code: x.code, libelle: x.libelle, organisme: x.organisme, risque: x.risque, base: x.baseSal || x.basePat, part_salariale: x.montantSal, part_patronale: x.montantPat });
    } else if (idVue === "vw_payroll_comparison") {
      for (const l of lignes) { const m = l.minima; out.push({ ...base(p, l), classification: l.c.niveauClassification, minimum_legal: m.legal, minimum_conventionnel: m.conventionnel?.valeur ?? null, minimum_entreprise: m.entreprise?.valeur ?? null, contractuel: m.contractuel, verse: m.verse, applicable: m.applicable, ecart: m.ecart, conforme: m.conforme ? "oui" : "non", source: m.source, salaire_contractuel: N(l.c.salaireBrutMensuel) }); }
    } else if (idVue === "vw_payroll_anomaly") {
      const an = await db.select({ x: paieAnomalies, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService }).from(paieAnomalies).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieAnomalies.idCollaborateur)).where(eq(paieAnomalies.idPeriode, id));
      for (const r of an) out.push({ periode: cle(p.annee, p.mois), matricule: r.x.idCollaborateur, nom: r.nom, prenom: r.prenom, service: r.service, controle: r.x.controle, priorite: r.x.priorite, statut: r.x.statut, libelle: r.x.libelle, valeur_detectee: r.x.valeurDetectee, valeur_attendue: r.x.valeurAttendue, decision: r.x.decision });
    } else if (idVue === "vw_payroll_retroactivity") {
      const rr = await db.select({ x: paieRectifications, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService }).from(paieRectifications).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieRectifications.idCollaborateur)).where(eq(paieRectifications.idPeriode, id));
      for (const r of rr) out.push({ periode: cle(p.annee, p.mois), matricule: r.x.idCollaborateur, nom: r.nom, prenom: r.prenom, service: r.service, numero: r.x.numero, motif: r.x.motif, ecart_brut: N(r.x.ecartBrut), ecart_net: N(r.x.ecartNet), ecart_cout: N(r.x.ecartCout), date: r.x.creeLe.toISOString().slice(0, 10) });
    }
  }
  return out;
}

/** Exécute une requête (vérifiée), journalise l'exécution et met à jour les statistiques de la requête enregistrée. */
export async function executerRequete(db: Db, a: Acteur, d: Definition, o: { idRequete?: number | null; export?: boolean } = {}): Promise<Res<{ resultat: Resultat }>> {
  if (!rh(a)) return echec("Le DataLab Paie est réservé aux RH.");
  const e = verifierDefinition(d);
  if (e.length) return echec(e.join(" "));
  const t0 = Date.now();
  const lignes = await construireVue(db, a, d.vue, d.periodes);
  if (!lignes) return echec("Vue indisponible.");
  let resultat: Resultat;
  try { resultat = executer(d, lignes); } catch (x) { return echec((x as Error).message); }
  const dureeMs = Date.now() - t0;
  await db.insert(datalabExecutions).values({ idRequete: o.idRequete ?? null, idUtilisateur: a.idUtilisateur, definition: d, nbLignes: resultat.lignes.length, dureeMs, export: !!o.export });
  if (o.idRequete) await db.update(datalabRequetes).set({ derniereExecution: new Date(), dureeMs, nbLignes: resultat.total, resultatControle: resultat.total === 0 ? "aucune ligne" : `${resultat.total} ligne(s)` }).where(eq(datalabRequetes.id, o.idRequete));
  if (o.export) await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "datalab_export", objet: d.vue, detail: { lignes: resultat.lignes.length, periodes: d.periodes, requete: o.idRequete ?? null } });
  return { ok: true, resultat: { ...resultat, dureeMs } };
}

export type RequeteLigne = typeof datalabRequetes.$inferSelect & { proprietaire: string | null; moi: boolean };
export async function listerRequetes(db: Db, a: Acteur): Promise<RequeteLigne[]> {
  if (!rh(a)) return [];
  const rows = await db.select({ r: datalabRequetes, email: utilisateurs.email }).from(datalabRequetes).leftJoin(utilisateurs, eq(utilisateurs.id, datalabRequetes.idProprietaire))
    .where(or(eq(datalabRequetes.idProprietaire, a.idUtilisateur), eq(datalabRequetes.partagee, true))).orderBy(asc(datalabRequetes.nom));
  return rows.map((x) => ({ ...x.r, proprietaire: x.email, moi: x.r.idProprietaire === a.idUtilisateur }));
}
export async function lireRequete(db: Db, a: Acteur, id: number): Promise<RequeteLigne | null> {
  return (await listerRequetes(db, a)).find((r) => r.id === id) ?? null;
}
/** Enregistre une requête (nouvelle, ou nouvelle version d'une requête dont on est propriétaire). */
export async function enregistrerRequete(db: Db, a: Acteur, o: { id?: number | null; nom: string; description: string; partagee: boolean; definition: Definition }): Promise<Res<{ id: number }>> {
  if (!rh(a)) return echec("Le DataLab Paie est réservé aux RH.");
  const nom = o.nom.trim();
  if (nom.length < 3 || nom.length > 120) return echec("Nom de la requête : 3 à 120 caractères.");
  const e = verifierDefinition(o.definition);
  if (e.length) return echec(e.join(" "));
  if (o.id) {
    const [r] = await db.select().from(datalabRequetes).where(eq(datalabRequetes.id, o.id));
    if (!r) return echec("Requête introuvable.");
    if (r.idProprietaire !== a.idUtilisateur) return echec("Seul le propriétaire peut modifier une requête partagée : enregistrez-en une copie.");
    await db.update(datalabRequetes).set({ nom, description: o.description.trim(), partagee: o.partagee, definition: o.definition, version: r.version + 1, modifieLe: new Date() }).where(eq(datalabRequetes.id, o.id));
    return { ok: true, id: o.id };
  }
  const [r] = await db.insert(datalabRequetes).values({ nom, description: o.description.trim(), partagee: o.partagee, definition: o.definition, idProprietaire: a.idUtilisateur }).returning({ id: datalabRequetes.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "datalab_requete_enregistree", objet: String(r.id), detail: { nom } });
  return { ok: true, id: r.id };
}
export async function supprimerRequete(db: Db, a: Acteur, id: number): Promise<Res> {
  if (!rh(a)) return echec("Le DataLab Paie est réservé aux RH.");
  const del = await db.delete(datalabRequetes).where(and(eq(datalabRequetes.id, id), eq(datalabRequetes.idProprietaire, a.idUtilisateur))).returning({ id: datalabRequetes.id });
  if (!del.length) return echec("Seul le propriétaire peut supprimer cette requête.");
  return { ok: true };
}
/** Historique des exécutions et extractions (les plus récentes d'abord). */
export async function historiqueExecutions(db: Db, a: Acteur, limite = 30) {
  if (!rh(a)) return [];
  return db.select({ x: datalabExecutions, email: utilisateurs.email }).from(datalabExecutions).leftJoin(utilisateurs, eq(utilisateurs.id, datalabExecutions.idUtilisateur)).orderBy(desc(datalabExecutions.creeLe)).limit(limite);
}

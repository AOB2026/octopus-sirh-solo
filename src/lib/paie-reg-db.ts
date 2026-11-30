import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, congesAcquisitions, infosPersonnelles, demandesAbsence, documents, journalAudit, paieBulletins, paieDossiers, paieElements, paiePeriodes, paieRectifications, paieRetenues, paieRetenuesPrelevements, paieVariablesReg, parametres } from "@/db/schema";
import { ajouterJours, compterJoursOuvres, joursOuvresDansBornes } from "./gta";
import type { Acteur, Resultat } from "./gta-db";
import { getEntreprise } from "./parametres";
import { dernierJour, libelleMois, premierJour } from "./paie";
import {
  calculerBulletinReg, categorieDe, CUMULS_VIDES, PARAM_REG_DEFAUT, VARIABLES_REG_VIDES, verifierParamReg, seuilsPour,
  type Cumuls, type ElementRecurrent, type NatureElement, type ParamReg, type ResultatReg, type SalarieReg, type VariableLigne, type VariablesReg,
} from "./paie-reglementaire";
import { DOSSIER_PAR_DEFAUT, formaterIban, manquesDossier, verifierDossier, compacter, type DossierPaie } from "./paie-admin";
import { genererBulletinRegPdf } from "./bulletin-reg-pdf";
import { appliquerRetenues, type RetenueActive, type RetenueAppliquee } from "./paie-solde";
import { COLONNES_IMPORT, lireImportVariables } from "./paie-import";
import { cyclesEnVigueur } from "./cycles-db";
import { construireCalendrier, type CalendrierPaie } from "./calendrier-paie";
import { comparerMinima, type ComparaisonMinima } from "./regles-paie";
import { reglesValidees } from "./regles-paie-db";
import { enregistrerPrelevements, retenuesActives } from "./paie-retenues-db";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
/** Adresses postales des salariés (bloc destinataire du bulletin, lot 74). */
async function adresses(db: Db, ids: number[]) {
  const l = ids.length ? await db.select().from(infosPersonnelles).where(inArray(infosPersonnelles.idCollaborateur, ids)) : [];
  return new Map(l.filter((x) => x.adresse).map((x) => [x.idCollaborateur, { ligne: x.adresse!, codePostal: x.codePostal ?? "", ville: x.ville ?? "" }]));
}
const N = (v: unknown) => Number(v);
const rh = (a: Acteur) => a.role === "RH_ADMIN";
const NATURES: NatureElement[] = ["gain_soumis", "gain_non_soumis", "retenue_brute", "retenue_nette", "avantage_nature"];
export const LIBELLE_NATURE: Record<NatureElement, string> = {
  gain_soumis: "Gain soumis à cotisations (prime, commission)", gain_non_soumis: "Gain non soumis (indemnité de frais, remboursement)",
  retenue_brute: "Retenue sur le brut", retenue_nette: "Retenue sur le net (acompte, saisie, avance)", avantage_nature: "Avantage en nature (véhicule, logement…)",
};

// ───────────── Paramètres ─────────────
const CLE_PARAM = "paie_reglementaire", CLE_ENTREPRISE = "paie_entreprise";

export async function getParamReg(db: Db): Promise<ParamReg> {
  const [p] = await db.select().from(parametres).where(eq(parametres.cle, CLE_PARAM));
  if (!p) return PARAM_REG_DEFAUT;
  try {
    const s = JSON.parse(p.valeur) as Partial<ParamReg>;
    const codes = new Set((s.cotisations ?? []).map((c) => c.code));
    const cotisations = [...(s.cotisations ?? []), ...PARAM_REG_DEFAUT.cotisations.filter((c) => !codes.has(c.code))];
    return { ...PARAM_REG_DEFAUT, ...s, rgdu: { ...PARAM_REG_DEFAUT.rgdu, ...s.rgdu }, mutuelle: { ...PARAM_REG_DEFAUT.mutuelle, ...s.mutuelle }, ticket: { ...PARAM_REG_DEFAUT.ticket, ...s.ticket },
      heuresSup: { ...PARAM_REG_DEFAUT.heuresSup, ...s.heuresSup }, maladie: { ...PARAM_REG_DEFAUT.maladie, ...s.maladie }, cotisations };
  } catch { return PARAM_REG_DEFAUT; }
}
export async function setParamReg(db: Db, a: Acteur, p: ParamReg): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const err = verifierParamReg(p);
  if (err.length) return echec(err.join(" "));
  const v = JSON.stringify({ ...p, paliersAnciennete: [...p.paliersAnciennete].sort((x, y) => x.annees - y.annees) });
  await db.insert(parametres).values({ cle: CLE_PARAM, valeur: v, description: "Paramètres de la paie réglementaire (taux, plafonds, SMIC)" }).onConflictDoUpdate({ target: parametres.cle, set: { valeur: v } });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_parametres_modifies", detail: { moteur: "complet", millesime: p.millesime, smic: p.smicHoraire, pmss: p.pmss } });
  return { ok: true };
}

export type EntreprisePaie = { siret: string; ape: string; idcc: string; convention: string; urssaf: string; caisseRetraite: string; organismePrevoyance: string; mutuelle: string; ibanEntreprise: string; bicEntreprise: string; ics: string; jourPaiement: number };
export const ENTREPRISE_PAIE_DEFAUT: EntreprisePaie = {
  siret: "123 456 789 00012", ape: "4711D - Supermarchés", idcc: "2216", convention: "Commerce de détail et de gros à prédominance alimentaire",
  urssaf: "117 000000000000012", caisseRetraite: "Agirc-Arrco", organismePrevoyance: "Organisme de prévoyance (fictif)", mutuelle: "Mutuelle d'entreprise (fictive)",
  ibanEntreprise: "FR7630006000011234567890189", bicEntreprise: "AGRIFRPP", ics: "FR12ZZZ123456", jourPaiement: 0,
};
export async function getEntreprisePaie(db: Db): Promise<EntreprisePaie> {
  const [p] = await db.select().from(parametres).where(eq(parametres.cle, CLE_ENTREPRISE));
  if (!p) return ENTREPRISE_PAIE_DEFAUT;
  try { return { ...ENTREPRISE_PAIE_DEFAUT, ...JSON.parse(p.valeur) }; } catch { return ENTREPRISE_PAIE_DEFAUT; }
}
export async function setEntreprisePaie(db: Db, a: Acteur, e: EntreprisePaie): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const { ibanValide, bicValide } = await import("./paie-admin");
  if (e.ibanEntreprise.trim() && !ibanValide(e.ibanEntreprise)) return echec("IBAN de l'entreprise invalide.");
  if (e.bicEntreprise.trim() && !bicValide(e.bicEntreprise)) return echec("BIC de l'entreprise invalide.");
  const net = Object.fromEntries(Object.entries(e).map(([k, v]) => [k, typeof v === "string" ? v.trim().slice(0, 120) : v])) as EntreprisePaie;
  const v = JSON.stringify(net);
  await db.insert(parametres).values({ cle: CLE_ENTREPRISE, valeur: v, description: "Identifiants de l'employeur pour la paie (SIRET, URSSAF, convention, compte de débit)" }).onConflictDoUpdate({ target: parametres.cle, set: { valeur: v } });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_employeur_modifie" });
  return { ok: true };
}

// ───────────── Dossiers de paie ─────────────
const versDossier = (d?: typeof paieDossiers.$inferSelect): DossierPaie | null => d ? ({
  numeroSecu: d.numeroSecu ?? "", iban: d.iban ?? "", bic: d.bic ?? "", modePaiement: d.modePaiement as DossierPaie["modePaiement"], pasMode: d.pasMode as DossierPaie["pasMode"], pasTaux: N(d.pasTaux),
  mutuelle: d.mutuelle as DossierPaie["mutuelle"], motifDispense: d.motifDispense ?? "", prevoyance: d.prevoyance, abonnementTransport: N(d.abonnementTransport),
  titresRestaurant: d.titresRestaurant, situationFamiliale: d.situationFamiliale ?? "", categorie: d.categorie ?? "",
}) : null;

export async function lireDossier(db: Db, a: Acteur, id: number): Promise<DossierPaie | null> {
  if (!rh(a)) return null;
  const [d] = await db.select().from(paieDossiers).where(eq(paieDossiers.idCollaborateur, id));
  return versDossier(d);
}

export async function enregistrerDossier(db: Db, a: Acteur, id: number, d: DossierPaie): Promise<Resultat> {
  if (!rh(a)) return echec("Seuls les RH peuvent modifier un dossier de paie.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c) return echec("Collaborateur introuvable.");
  const err = verifierDossier(d);
  if (err.length) return echec(err.join(" "));
  const val = {
    idCollaborateur: id, numeroSecu: compacter(d.numeroSecu) || null, iban: compacter(d.iban) || null, bic: compacter(d.bic) || null, modePaiement: d.modePaiement,
    pasMode: d.pasMode, pasTaux: String(d.pasMode === "personnalise" || d.pasMode === "individualise" ? d.pasTaux : 0), mutuelle: d.mutuelle, motifDispense: d.mutuelle === "dispense" ? d.motifDispense.trim().slice(0, 120) : null,
    prevoyance: d.prevoyance, abonnementTransport: String(d.abonnementTransport), titresRestaurant: d.titresRestaurant, situationFamiliale: d.situationFamiliale.trim().slice(0, 40) || null,
    categorie: d.categorie || null, modifieLe: new Date(),
  };
  await db.insert(paieDossiers).values(val).onConflictDoUpdate({ target: paieDossiers.idCollaborateur, set: val });
  // Données bancaires et NIR : jamais dans le détail du journal.
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_dossier_modifie", objet: String(id), detail: { pas: d.pasMode, mutuelle: d.mutuelle, iban: d.iban.trim() ? "renseigné" : "vide" } });
  return { ok: true };
}

export type ResumeDossier = { id: number; nom: string; prenom: string; service: string; typeContrat: string; categorie: string; existe: boolean; manques: string[]; iban: string; pasMode: string };
export async function listerDossiers(db: Db, a: Acteur): Promise<ResumeDossier[]> {
  if (!rh(a)) return [];
  const cs = await db.select().from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"))).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  const ds = new Map((await db.select().from(paieDossiers)).map((d) => [d.idCollaborateur, d]));
  return cs.filter((c) => c.typeContrat !== "Freelance").map((c) => {
    const d = ds.get(c.idCollaborateur), dos = versDossier(d);
    return { id: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, typeContrat: c.typeContrat, categorie: dos?.categorie || categorieDe(c.typeContrat, c.niveauClassification), existe: !!d, manques: manquesDossier(dos), iban: dos?.iban ?? "", pasMode: dos?.pasMode ?? "neutre" };
  });
}

// ───────────── Éléments récurrents ─────────────
export type ElementLigne = { id: number; libelle: string; nature: NatureElement; mode: "montant" | "pourcentage_base"; valeur: number; dateDebut: string; dateFin: string | null };
export async function elementsDe(db: Db, a: Acteur, id: number): Promise<ElementLigne[]> {
  if (!rh(a)) return [];
  const l = await db.select().from(paieElements).where(eq(paieElements.idCollaborateur, id)).orderBy(desc(paieElements.dateDebut), desc(paieElements.id));
  return l.map((e) => ({ id: e.id, libelle: e.libelle, nature: e.nature as NatureElement, mode: e.mode as ElementLigne["mode"], valeur: N(e.valeur), dateDebut: e.dateDebut, dateFin: e.dateFin }));
}
export async function ajouterElement(db: Db, a: Acteur, id: number, e: { libelle: string; nature: string; mode: string; valeur: number; dateDebut: string; dateFin: string | null }): Promise<Resultat> {
  if (!rh(a)) return echec("Seuls les RH peuvent modifier la paie.");
  if (!e.libelle.trim()) return echec("Un libellé est obligatoire.");
  if (!NATURES.includes(e.nature as NatureElement)) return echec("Nature d'élément inconnue.");
  if (e.mode !== "montant" && e.mode !== "pourcentage_base") return echec("Mode de calcul inconnu.");
  if (!(Number.isFinite(e.valeur) && e.valeur > 0 && e.valeur <= (e.mode === "pourcentage_base" ? 100 : 100000))) return echec(e.mode === "pourcentage_base" ? "Pourcentage entre 0 et 100 attendu." : "Montant positif attendu.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.dateDebut)) return echec("Date de début invalide.");
  if (e.dateFin && (!/^\d{4}-\d{2}-\d{2}$/.test(e.dateFin) || e.dateFin < e.dateDebut)) return echec("La date de fin doit suivre la date de début.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c) return echec("Collaborateur introuvable.");
  await db.insert(paieElements).values({ idCollaborateur: id, libelle: e.libelle.trim().slice(0, 80), nature: e.nature, mode: e.mode, valeur: String(e.valeur), dateDebut: e.dateDebut, dateFin: e.dateFin || null });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_element_ajoute", objet: String(id), detail: { libelle: e.libelle.trim().slice(0, 80), nature: e.nature } });
  return { ok: true };
}
/** Met fin à un élément récurrent (jamais supprimé : l'historique des bulletins reste explicable). */
export async function terminerElement(db: Db, a: Acteur, idElement: number, dateFin: string): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const [e] = await db.select().from(paieElements).where(eq(paieElements.id, idElement));
  if (!e) return echec("Élément introuvable.");
  if (dateFin < e.dateDebut) return echec("La date de fin doit suivre la date de début.");
  await db.update(paieElements).set({ dateFin }).where(eq(paieElements.id, idElement));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_element_termine", objet: String(e.idCollaborateur), detail: { libelle: e.libelle, dateFin } });
  return { ok: true };
}

// ───────────── Périodes et variables ─────────────
/** Personnes payées sur le mois : pas de freelance, sous contrat sur le mois, sortie non antérieure au mois. */
export async function personnesPayablesReg(db: Db, annee: number, mois: number) {
  const debut = premierJour(annee, mois), fin = dernierJour(annee, mois);
  const l = await db.select().from(collaborateurs).where(and(
    lte(collaborateurs.dateEmbauche, fin),
    or(isNull(collaborateurs.dateFinContrat), gte(collaborateurs.dateFinContrat, debut)),
    or(isNull(collaborateurs.dateSortie), gte(collaborateurs.dateSortie, debut)),
  )).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  return l.filter((c) => c.typeContrat !== "Freelance");
}

export type VariablesSaisie = VariablesReg & { verifie: boolean; commentaire: string };
export const lireVars = (v?: typeof paieVariablesReg.$inferSelect): VariablesSaisie => v ? ({
  hs25: N(v.hs25), hs50: N(v.hs50), hc10: N(v.hc10), hc25: N(v.hc25), absNonRemJours: N(v.absNonRemJours),
  maladie: { joursOuvres: N(v.maladieJoursOuvres), joursIndemnises: N(v.maladieJoursIndemnises), joursCarence: N(v.maladieCarence), maintienPct: v.maladieMaintienPct === null ? null : N(v.maladieMaintienPct) },
  lignes: (v.lignes as VariableLigne[]) ?? [], verifie: v.verifie, commentaire: v.commentaire ?? "",
}) : ({ ...VARIABLES_REG_VIDES, maladie: { ...VARIABLES_REG_VIDES.maladie }, lignes: [], verifie: false, commentaire: "" });

export type Controle = { niveau: "erreur" | "avertissement"; message: string; code?: string; detecte?: string; attendu?: string };
export type LigneAgent = {
  c: typeof collaborateurs.$inferSelect; dossier: DossierPaie | null; categorie: SalarieReg["categorie"]; elements: ElementRecurrent[]; variables: VariablesSaisie;
  resultat: ResultatReg; controles: Controle[]; netPrecedent: number | null; brutPrecedent: number | null; retenues: RetenueAppliquee[]; calendrier: CalendrierPaie; minima: ComparaisonMinima;
  dossierModifieLe: Date | null; cycle: string | null;
};
const eu = (x: number) => `${x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/**
 * Bibliothèque des contrôles de paie (lots 34-35). Chaque contrôle a un code stable (suivi dans le centre d'anomalies),
 * une valeur détectée et une valeur attendue. Seuils paramétrables (page des paramètres), modulables par catégorie.
 */
function controler(l: Omit<LigneAgent, "controles">, vars: VariablesSaisie, p: ParamReg, ctx: { siret: string; fin: string }): Controle[] {
  const ctl: Controle[] = [];
  const t = l.resultat.totaux, S = seuilsPour(p, l.categorie);
  const add = (niveau: Controle["niveau"], code: string, message: string, detecte = "", attendu = "") => ctl.push({ niveau, code, message, detecte, attendu });
  if (t.netAPayer < 0) add("erreur", "NET_NEGATIF", "Net à payer négatif.", eu(t.netAPayer), "≥ 0 €");
  if (t.brut <= 0) add("erreur", "BRUT_NUL", "Brut nul ou négatif.", eu(t.brut), "> 0 €");
  if (!ctx.siret.trim()) add("erreur", "SANS_SIRET", "SIRET de l'établissement absent (paramètres de l'entreprise).", "vide", "14 chiffres");
  if (!l.c.niveauClassification?.trim()) add("erreur", "SANS_CLASSIFICATION", "Classification absente du dossier salarié.", "vide", "niveau conventionnel");
  // doublon exact d'une ligne ponctuelle
  const vus = new Set<string>();
  for (const x of vars.lignes) { const k = `${x.nature}|${x.libelle.trim().toLowerCase()}|${x.montant}`; if (vus.has(k)) { add("erreur", "DOUBLON_LIGNE", `Ligne saisie deux fois : « ${x.libelle} » (${eu(x.montant)}).`, "2 lignes identiques", "1 ligne"); break; } vus.add(k); }
  // minimum applicable (lot 34)
  const m = l.minima;
  if (!m.conforme) {
    const bloquant = S.minimaBloquants && !m.fictif;
    add(bloquant ? "erreur" : "avertissement", "MIN_SALAIRE", `Salaire inférieur au minimum applicable (${m.source})${m.fictif ? " ; minimum fictif de démonstration, à valider" : ""}.`, eu(Math.min(m.contractuel, m.verse ?? m.contractuel)), `≥ ${eu(m.applicable)}`);
  }
  if (m.conflits.length) add("avertissement", "REGLES_CONFLIT", `Règles concurrentes en vigueur (${m.conflits.map((r) => r.reference || r.nom).join(" ; ")}) : la règle de plus haute priorité est appliquée, validation humaine demandée.`, `${m.conflits.length + 1} règles`, "1 règle");
  for (const a of l.resultat.alertes) if (!/négatif/.test(a) && !/inférieur au SMIC/.test(a)) add("avertissement", "MOTEUR", a);
  const man = manquesDossier(l.dossier).filter((x) => !/taux neutre/.test(x));
  if (!l.dossier) add("avertissement", "DOSSIER_ABSENT", "Dossier de paie non créé : valeurs par défaut utilisées (taux neutre, mutuelle…).");
  else if (man.length) add("avertissement", "DOSSIER_INCOMPLET", `Dossier incomplet : ${man.join(", ")}.`);
  if (l.dossierModifieLe && S.dossierModifieJours > 0) {
    const ecart = (Date.parse(ctx.fin + "T23:59:59Z") - l.dossierModifieLe.getTime()) / 86400000;
    if (ecart >= 0 && ecart <= S.dossierModifieJours) add("avertissement", "DOSSIER_MODIFIE", `Dossier de paie (coordonnées bancaires, prélèvement à la source…) modifié le ${l.dossierModifieLe.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}, peu avant la paie : vérifier la modification.`, l.dossierModifieLe.toISOString().slice(0, 10), `> ${S.dossierModifieJours} j avant la fin du mois`);
  }
  const variation = (a: number, b: number | null) => (b && b > 0 ? Math.abs(a - b) / b * 100 : 0);
  if (variation(t.netAPayer, l.netPrecedent) > S.variationNetPct) add("avertissement", "VAR_NET", `Net à payer en écart de plus de ${S.variationNetPct} % avec le mois précédent (${eu(l.netPrecedent ?? 0)}).`, eu(t.netAPayer), `± ${S.variationNetPct} %`);
  if (variation(t.brut, l.brutPrecedent) > S.variationBrutPct) add("avertissement", "VAR_BRUT", `Brut en écart de plus de ${S.variationBrutPct} % avec le mois précédent (${eu(l.brutPrecedent ?? 0)}).`, eu(t.brut), `± ${S.variationBrutPct} %`);
  const prime = vars.lignes.filter((x) => x.nature === "gain_soumis").reduce((a, x) => Math.max(a, x.montant), 0);
  if (prime > S.primeMax) add("avertissement", "PRIME_ELEVEE", `Prime ou gain ponctuel supérieur à ${eu(S.primeMax)} : justificatif à vérifier.`, eu(prime), `≤ ${eu(S.primeMax)}`);
  const abs = vars.maladie.joursOuvres + vars.absNonRemJours;
  if (abs >= S.absenceLongueJours) add("avertissement", "ABSENCE_LONGUE", `Absence longue sur le mois (${abs} jours ouvrés) : vérifier maintien de salaire, indemnités et signalement.`, `${abs} j`, `< ${S.absenceLongueJours} j`);
  if (/dirigeant/i.test(l.c.niveauClassification) && (vars.hs25 + vars.hs50 > 0)) add("avertissement", "HS_DIRIGEANT", "Heures supplémentaires saisies pour un cadre dirigeant (non éligible en principe).");
  if (l.categorie === "stagiaire" && t.brut > 0 && l.c.typeContrat !== "Stage") add("avertissement", "CATEGORIE", "Catégorie « stagiaire » sur un contrat qui n'est pas un stage.");
  const hs = vars.hs25 + vars.hs50 + vars.hc10 + vars.hc25;
  if (t.heures > 0 && hs > S.heuresSupMax) add("avertissement", "HS_VOLUME", "Volume d'heures supplémentaires très élevé sur le mois (contrôler la saisie).", `${hs} h`, `≤ ${S.heuresSupMax} h`);
  return ctl;
}

export async function calculerPeriode(db: Db, idPeriode: number, param?: ParamReg, filtre?: number[], opts: { retenuesFigees?: Map<number, RetenueActive[]>; variables?: Map<number, VariablesSaisie> } = {}): Promise<{ periode: typeof paiePeriodes.$inferSelect; lignes: LigneAgent[] } | null> {
  const [periode] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!periode) return null;
  const p = param ?? await getParamReg(db);
  const debut = premierJour(periode.annee, periode.mois), fin = dernierJour(periode.annee, periode.mois);
  let personnes = await personnesPayablesReg(db, periode.annee, periode.mois);
  if (filtre) personnes = personnes.filter((c) => filtre.includes(c.idCollaborateur));
  const ids = personnes.map((c) => c.idCollaborateur);
  if (ids.length === 0) return { periode, lignes: [] };
  const dossiers = new Map((await db.select().from(paieDossiers).where(inArray(paieDossiers.idCollaborateur, ids))).map((d) => [d.idCollaborateur, d]));
  const els = await db.select().from(paieElements).where(and(inArray(paieElements.idCollaborateur, ids), lte(paieElements.dateDebut, fin), or(isNull(paieElements.dateFin), gte(paieElements.dateFin, debut))));
  const vars = new Map((await db.select().from(paieVariablesReg).where(eq(paieVariablesReg.idPeriode, idPeriode))).map((v) => [v.idCollaborateur, v]));
  const precedents = await db.select({ id: paieBulletins.idCollaborateur, mois: paiePeriodes.mois, detail: paieBulletins.detail, net: paieBulletins.netAPayer })
    .from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
    .where(and(inArray(paieBulletins.idCollaborateur, ids), eq(paiePeriodes.annee, periode.annee), lt(paiePeriodes.mois, periode.mois), eq(paieBulletins.moteur, "complet"), eq(paiePeriodes.statut, "validee")))
    .orderBy(asc(paiePeriodes.mois));
  const dernierParPersonne = new Map<number, (typeof precedents)[number]>();
  for (const b of precedents) dernierParPersonne.set(b.id, b);
  // pour le contrôle d'écart : net du dernier bulletin validé, quelle que soit l'année
  const netsPrec = new Map<number, number>(), brutsPrec = new Map<number, number>();
  const tous = await db.select({ id: paieBulletins.idCollaborateur, net: paieBulletins.netAPayer, brut: paieBulletins.brutTotal, annee: paiePeriodes.annee, mois: paiePeriodes.mois }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
    .where(and(inArray(paieBulletins.idCollaborateur, ids), eq(paiePeriodes.statut, "validee"), or(lt(paiePeriodes.annee, periode.annee), and(eq(paiePeriodes.annee, periode.annee), lt(paiePeriodes.mois, periode.mois)))))
    .orderBy(asc(paiePeriodes.annee), asc(paiePeriodes.mois));
  for (const b of tous) { netsPrec.set(b.id, N(b.net)); brutsPrec.set(b.id, N(b.brut)); }
  const regles = await reglesValidees(db), emp = await getEntreprisePaie(db);
  const actives = opts.retenuesFigees ?? await retenuesActives(db, ids, fin);
  const cyclesH = await cyclesEnVigueur(db, ids, fin);
  const absMois = await db.select({ id: demandesAbsence.idCollaborateur, type: demandesAbsence.type, debut: demandesAbsence.dateDebut, fin: demandesAbsence.dateFin, jours: demandesAbsence.jours }).from(demandesAbsence)
    .where(and(inArray(demandesAbsence.idCollaborateur, ids), eq(demandesAbsence.statut, "validee"), lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debut)));

  const lignes: LigneAgent[] = personnes.map((c) => {
    const dos = versDossier(dossiers.get(c.idCollaborateur));
    const categorie = (dos?.categorie as SalarieReg["categorie"]) || categorieDe(c.typeContrat, c.niveauClassification);
    const elements: ElementRecurrent[] = els.filter((e) => e.idCollaborateur === c.idCollaborateur).map((e) => ({ code: `REC${e.id}`, libelle: e.libelle, nature: e.nature as NatureElement, mode: e.mode as ElementRecurrent["mode"], valeur: N(e.valeur) }));
    const variables = opts.variables?.get(c.idCollaborateur) ?? lireVars(vars.get(c.idCollaborateur));
    const defautSansMutuelle = categorie === "apprenti" || categorie === "stagiaire";
    const salarie: SalarieReg = {
      id: c.idCollaborateur, categorie, typeContrat: c.typeContrat, salaireBase: N(c.salaireBrutMensuel), tauxTemps: N(c.tauxTempsTravail),
      dateEmbauche: c.dateEmbauche, dateFinContrat: c.dateFinContrat, dateSortie: c.dateSortie,
      mutuelle: dos ? dos.mutuelle : defautSansMutuelle ? "dispense" : "affilie", prevoyance: dos ? dos.prevoyance : true,
      pas: dos ? { mode: dos.pasMode, taux: dos.pasTaux } : { mode: "neutre", taux: 0 },
      abonnementTransport: dos?.abonnementTransport ?? 0, tickets: dos ? dos.titresRestaurant : categorie !== "stagiaire", soldeCp: N(c.soldeCp), soldeRtt: N(c.soldeRtt), heuresHebdoCycle: cyclesH.get(c.idCollaborateur)?.heures,
    };
    const cumuls: Cumuls = (dernierParPersonne.get(c.idCollaborateur)?.detail as { cumuls?: Cumuls } | null)?.cumuls ?? CUMULS_VIDES;
    const entree = { annee: periode.annee, mois: periode.mois, debut, fin, salarie, recurrents: elements, variables, cumuls };
    let resultat = calculerBulletinReg(entree, p);
    // Retenues sur le net (acomptes, avances, saisies, pensions) : montants plafonnés selon le net disponible et la quotité saisissable
    const retenues = appliquerRetenues(actives.get(c.idCollaborateur) ?? [], resultat.totaux.netAPayer);
    if (retenues.length) resultat = calculerBulletinReg({ ...entree, variables: { ...variables, lignes: [...variables.lignes, ...retenues.map((x) => ({ nature: "retenue_nette" as NatureElement, libelle: x.libelle, montant: x.montant }))] } }, p);
    const cy = cyclesH.get(c.idCollaborateur);
    const calendrier = construireCalendrier({
      annee: periode.annee, mois: periode.mois, dateEntree: c.dateEmbauche, dateSortie: c.dateSortie ?? null, affichage: p.calendrier?.affichage ?? "toujours",
      cycle: cy ? { semaines: cy.semaines, dateDebut: cy.dateDebut } : null,
      absences: absMois.filter((x) => x.id === c.idCollaborateur).map((x) => ({ type: x.type, debut: x.debut, fin: x.fin, demi: x.debut === x.fin && N(x.jours) === 0.5 ? "matin" as const : null })),
    });
    const ligneBase = resultat.remuneration.find((x) => x.code === "BASE");
    const minima = comparerMinima({
      regles, date: fin, classification: c.niveauClassification, tauxTemps: N(c.tauxTempsTravail), salaireContractuel: N(c.salaireBrutMensuel),
      salaireVerse: ligneBase && ligneBase.taux && categorie !== "stagiaire" ? Math.round(ligneBase.taux * p.heuresLegales * 100) / 100 : null,
      smicMensuelTempsPlein: Math.round(p.smicHoraire * p.heuresLegales * 100) / 100, eligibleSmic: categorie !== "stagiaire" && categorie !== "apprenti" && c.typeContrat !== "Freelance",
    });
    const base = { c, dossier: dos, categorie, elements, variables, resultat, netPrecedent: netsPrec.get(c.idCollaborateur) ?? null, brutPrecedent: brutsPrec.get(c.idCollaborateur) ?? null, retenues, calendrier, minima, dossierModifieLe: dossiers.get(c.idCollaborateur)?.modifieLe ?? null, cycle: cy ? `${cy.code} - ${cy.libelle}` : null };
    return { ...base, controles: controler(base, variables, p, { siret: emp.siret, fin }) };
  });
  return { periode, lignes };
}

export async function ouvrirPeriodeComplete(db: Db, a: Acteur, annee: number, mois: number) {
  const { ouvrirPeriode } = await import("./paie-db");
  return ouvrirPeriode(db, a, annee, mois, "complet");
}

/** Contrôle de cohérence des variables d'un bulletin (bornes selon le mois). Renvoie le message d'erreur, ou null. */
function erreurVariables(p: { annee: number; mois: number }, v: VariablesSaisie): string | null {
  const dans = (x: number, min: number, max: number) => Number.isFinite(x) && x >= min && x <= max;
  const jo = compterJoursOuvres(premierJour(p.annee, p.mois), dernierJour(p.annee, p.mois));
  const jc = new Date(Date.UTC(p.annee, p.mois, 0)).getUTCDate();
  if (!dans(v.hs25, 0, 200) || !dans(v.hs50, 0, 200) || !dans(v.hc10, 0, 200) || !dans(v.hc25, 0, 200)) return ("Heures supplémentaires ou complémentaires : entre 0 et 200.");
  if (!dans(v.absNonRemJours, 0, jo)) return (`Jours d'absence non rémunérée : entre 0 et ${jo} (jours ouvrés du mois).`);
  if (!dans(v.maladie.joursOuvres, 0, jo)) return (`Jours ouvrés d'absence maladie : entre 0 et ${jo}.`);
  if (!dans(v.maladie.joursIndemnises, 0, jc) || !dans(v.maladie.joursCarence, 0, jc)) return (`Jours d'arrêt maladie : entre 0 et ${jc} (jours calendaires du mois).`);
  if (v.maladie.maintienPct !== null && !dans(v.maladie.maintienPct, 0, 100)) return ("Taux de maintien de salaire : entre 0 et 100 %.");
  if (v.lignes.length > 20) return ("20 lignes ponctuelles au maximum par bulletin.");
  for (const l of v.lignes) {
    if (!NATURES.includes(l.nature)) return ("Nature de ligne inconnue.");
    if (!l.libelle.trim()) return ("Chaque ligne ponctuelle doit avoir un libellé.");
    if (!dans(l.montant, 0.01, 1_000_000)) return (`Montant invalide pour « ${l.libelle} ».`);
  }
  return null;
}

export async function enregistrerVariablesReg(db: Db, a: Acteur, idPeriode: number, idCollaborateur: number, v: VariablesSaisie): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return echec("Période introuvable.");
  if (p.moteur !== "complet") return echec("Cette période utilise la paie simplifiée.");
  if (p.statut !== "en_cours") return echec("Cette période est validée : les variables ne sont plus modifiables.");
  const payables = await personnesPayablesReg(db, p.annee, p.mois);
  if (!payables.some((c) => c.idCollaborateur === idCollaborateur)) return echec("Ce collaborateur n'est pas payé sur cette période.");
  const errV = erreurVariables(p, v);
  if (errV) return echec(errV);
  const val = {
    idPeriode, idCollaborateur, hs25: String(v.hs25), hs50: String(v.hs50), hc10: String(v.hc10), hc25: String(v.hc25), absNonRemJours: String(v.absNonRemJours),
    maladieJoursOuvres: String(v.maladie.joursOuvres), maladieJoursIndemnises: String(v.maladie.joursIndemnises), maladieCarence: String(v.maladie.joursCarence),
    maladieMaintienPct: v.maladie.maintienPct === null ? null : String(v.maladie.maintienPct),
    lignes: v.lignes.map((l) => ({ nature: l.nature, libelle: l.libelle.trim().slice(0, 80), montant: l.montant })), verifie: v.verifie, commentaire: v.commentaire.trim().slice(0, 300) || null,
  };
  const [avant] = await db.select().from(paieVariablesReg).where(and(eq(paieVariablesReg.idPeriode, idPeriode), eq(paieVariablesReg.idCollaborateur, idCollaborateur)));
  await db.insert(paieVariablesReg).values(val).onConflictDoUpdate({ target: [paieVariablesReg.idPeriode, paieVariablesReg.idCollaborateur], set: val });
  // Lot 81 : l'ancienne valeur reste dans l'historique
  const { tracerVariables } = await import("./paie-cycle-db");
  await tracerVariables(db, idPeriode, idCollaborateur, avant ? lireVars(avant) : null, v, a.idUtilisateur);
  return { ok: true };
}

/** Importe depuis la GTA les absences non rémunérées et les arrêts maladie validés sur le mois. */
export async function importerAbsencesGtaReg(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ personnes: number; jours: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return echec("Période introuvable.");
  if (p.moteur !== "complet") return echec("Cette période utilise la paie simplifiée.");
  if (p.statut !== "en_cours") return echec("Cette période est validée.");
  const debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
  const payables = new Set((await personnesPayablesReg(db, p.annee, p.mois)).map((c) => c.idCollaborateur));
  const param = await getParamReg(db);
  const dem = await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.type, ["Absence non rémunérée", "Maladie"]), eq(demandesAbsence.statut, "validee"), lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debut)));
  type Cumul = { abs: number; malOuvres: number; malCal: number; carence: number };
  const par = new Map<number, Cumul>();
  for (const d of dem) {
    if (!payables.has(d.idCollaborateur)) continue;
    const c = par.get(d.idCollaborateur) ?? { abs: 0, malOuvres: 0, malCal: 0, carence: 0 };
    const ouvres = joursOuvresDansBornes(d.dateDebut, d.dateFin, debut, fin);
    if (d.type === "Absence non rémunérée") c.abs += ouvres;
    else {
      const ini = d.dateDebut > debut ? d.dateDebut : debut, fi = d.dateFin < fin ? d.dateFin : fin;
      const cal = Math.round((Date.parse(fi) - Date.parse(ini)) / 86400000) + 1;
      c.malOuvres += ouvres; c.malCal += cal;
      if (d.dateDebut >= debut) c.carence += Math.min(param.maladie.carenceJours, cal); // le délai de carence court au début de l'arrêt
    }
    par.set(d.idCollaborateur, c);
  }
  let jours = 0;
  for (const [id, c] of par) {
    jours += c.abs + c.malOuvres;
    const set = { absNonRemJours: String(c.abs), maladieJoursOuvres: String(c.malOuvres), maladieJoursIndemnises: String(Math.max(c.malCal - c.carence, 0)), maladieCarence: String(c.carence) };
    const [avant] = await db.select().from(paieVariablesReg).where(and(eq(paieVariablesReg.idPeriode, idPeriode), eq(paieVariablesReg.idCollaborateur, id)));
    const [apres] = await db.insert(paieVariablesReg).values({ idPeriode, idCollaborateur: id, ...set }).onConflictDoUpdate({ target: [paieVariablesReg.idPeriode, paieVariablesReg.idCollaborateur], set }).returning();
    const { tracerVariables } = await import("./paie-cycle-db");
    await tracerVariables(db, idPeriode, id, avant ? lireVars(avant) : null, lireVars(apres), a.idUtilisateur, "gta");
  }
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_import_gta", objet: String(idPeriode), detail: { personnes: par.size, jours, moteur: "complet" } });
  return { ok: true, personnes: par.size, jours };
}

// ───────────── Validation ─────────────
class Erreur extends Error {}
export async function validerPeriodeReg(db: Db, a: Acteur, idPeriode: number): Promise<Resultat<{ bulletins: number; avertissements: number }>> {
  if (!rh(a)) return echec("Seuls les RH peuvent valider une période de paie.");
  const param = await getParamReg(db);
  const entreprise = await getEntreprise(db), emp = await getEntreprisePaie(db);
  const calc = await calculerPeriode(db, idPeriode, param);
  if (!calc) return echec("Période introuvable.");
  if (calc.periode.statut !== "en_cours") return echec("Période déjà validée.");
  if (calc.periode.moteur !== "complet") return echec("Cette période utilise la paie simplifiée.");
  if (!calc.lignes.length) return echec("Aucun collaborateur à payer sur cette période.");
  // Trace des contrôles au moment de la validation (centre d'anomalies, lot 35) : sans effet sur la paie en cas d'échec
  try { const { enregistrerAnomalies } = await import("./anomalies-paie-db"); await enregistrerAnomalies(db, idPeriode, calc.lignes, a.idUtilisateur); } catch { /* trace seulement */ }
  const bloquants = calc.lignes.flatMap((l) => l.controles.filter((c) => c.niveau === "erreur").map((c) => `${l.c.prenom} ${l.c.nom} : ${c.message}`));
  if (bloquants.length) return echec(`Validation impossible, ${bloquants.length} anomalie${bloquants.length > 1 ? "s" : ""} bloquante${bloquants.length > 1 ? "s" : ""} : ${bloquants.slice(0, 3).join(" ; ")}${bloquants.length > 3 ? " …" : ""}`);
  const p = calc.periode, debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
  const avertissements = calc.lignes.reduce((n, l) => n + l.controles.length, 0);
  const adr = await adresses(db, calc.lignes.map((l) => l.c.idCollaborateur));
  try {
    const res = await db.transaction(async (tx) => {
      const pris = await tx.update(paiePeriodes).set({ statut: "validee", valideeLe: new Date(), parametres: { moteur: "complet", param, emp } }).where(and(eq(paiePeriodes.id, idPeriode), eq(paiePeriodes.statut, "en_cours"))).returning();
      if (!pris.length) throw new Erreur("Période introuvable ou déjà validée.");
      for (const l of calc.lignes) {
        const r = l.resultat, c = l.c, t = r.totaux;
        const pdf = await genererBulletinRegPdf({
          libellePeriode: libelleMois(p.annee, p.mois), debut, fin, idCollaborateur: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste, classification: c.niveauClassification,
          typeContrat: c.typeContrat, service: c.codeService, dateEmbauche: c.dateEmbauche, categorie: l.categorie, tauxTemps: N(c.tauxTempsTravail), numeroSecu: l.dossier?.numeroSecu ?? "",
          iban: l.dossier?.iban ?? "", modePaiement: l.dossier?.modePaiement ?? "virement", resultat: r, calendrier: l.calendrier, adresse: adr.get(c.idCollaborateur) ?? null,
        }, entreprise, emp);
        const contenu = Buffer.from(pdf);
        const [doc] = await tx.insert(documents).values({
          idCollaborateur: c.idCollaborateur, categorie: "Bulletin de paie", nomFichier: `Bulletin ${p.annee}-${String(p.mois).padStart(2, "0")} - ${c.prenom} ${c.nom}.pdf`.replace(/[\\/"]/g, "_"),
          typeMime: "application/pdf", tailleOctets: contenu.length, contenu, genere: true, idDeposant: a.idUtilisateur,
        }).returning({ id: documents.id });
        const mut = r.cotisations.find((x) => x.code === "MUTUELLE")?.montantSal ?? 0;
        await tx.insert(paieBulletins).values({
          idPeriode, idCollaborateur: c.idCollaborateur, codeService: c.codeService, classification: c.niveauClassification, lignes: [], moteur: "complet", detail: { ...r, calendrier: l.calendrier },
          brutTotal: String(t.brut), cotisationsSalariales: String(t.cotisationsSalariales), mutuelle: String(mut), netAPayer: String(t.netAPayer),
          cotisationsPatronales: String(t.cotisationsPatronales), coutEmployeur: String(t.coutEmployeur), idDocument: doc.id,
        });
        await enregistrerPrelevements(tx, idPeriode, l.retenues);
        await crediterConges(tx as unknown as Db, idPeriode, c.idCollaborateur, r.compteurs.cpAcquis ?? 0, r.compteurs.rttAcquis ?? 0);
      }
      await tx.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_periode_validee", objet: String(idPeriode), detail: { bulletins: calc.lignes.length, moteur: "complet", avertissements } });
      return { ok: true as const, bulletins: calc.lignes.length, avertissements };
    });
    // Information des salariés (hors transaction : un échec de notification ne doit jamais annuler la paie)
    try {
      const { notifier, utilisateursDeCollaborateurs } = await import("./notifications-db");
      for (const l of calc.lignes) {
        const us = await utilisateursDeCollaborateurs(db, [l.c.idCollaborateur]);
        if (us.length) await notifier(db, us, { titre: `Votre bulletin de paie de ${libelleMois(p.annee, p.mois)} est disponible`, lien: `/collaborateurs/${l.c.idCollaborateur}` });
      }
    } catch { /* sans effet sur la paie */ }
    // Dépôt dans les coffres-forts ouverts (bulletin et bulletin expliqué, lot 74) : hors transaction, sans effet sur la paie
    try {
      const { synchroniserCoffre } = await import("./coffre-db");
      for (const l of calc.lignes) await synchroniserCoffre(db, l.c.idCollaborateur);
    } catch { /* sans effet sur la paie */ }
    return res;
  } catch (e) {
    if (e instanceof Erreur) return echec(e.message);
    throw e;
  }
}

// ───────────── Acquisition des congés (lot 32) ─────────────
const r1 = (x: number) => Math.round(x * 10) / 10;
/**
 * Crédite le solde de congés du collaborateur des droits acquis sur le bulletin validé.
 * Les droits exacts (2,08 j…) sont conservés ; le solde (au dixième de jour) est crédité de la différence entre les cumuls arrondis, sans dérive.
 */
async function crediterConges(tx: Db, idPeriode: number, id: number, cp: number, rtt: number) {
  if (!(cp > 0) && !(rtt > 0)) return;
  const [avant] = await tx.select({ cp: sql<string>`coalesce(sum(${congesAcquisitions.cp}), 0)`, rtt: sql<string>`coalesce(sum(${congesAcquisitions.rtt}), 0)` }).from(congesAcquisitions).where(eq(congesAcquisitions.idCollaborateur, id));
  const cpC = r1(r1(N(avant.cp) + cp) - r1(N(avant.cp))), rttC = r1(r1(N(avant.rtt) + rtt) - r1(N(avant.rtt)));
  await tx.insert(congesAcquisitions).values({ idCollaborateur: id, idPeriode, cp: String(cp), rtt: String(rtt), cpCredite: String(cpC), rttCredite: String(rttC) });
  if (cpC !== 0 || rttC !== 0) await tx.update(collaborateurs).set({ soldeCp: sql`${collaborateurs.soldeCp} + ${String(cpC)}::numeric`, soldeRtt: sql`${collaborateurs.soldeRtt} + ${String(rttC)}::numeric` }).where(eq(collaborateurs.idCollaborateur, id));
}

// ───────────── Import en masse des variables (lot 32) ─────────────
/** Modèle CSV de la période : une ligne par salarié payé, colonnes prêtes à remplir. */
export async function modeleImport(db: Db, a: Acteur, idPeriode: number): Promise<string | null> {
  if (!rh(a)) return null;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p || p.moteur !== "complet") return null;
  const l = await personnesPayablesReg(db, p.annee, p.mois);
  const q = (x: string) => `"${x.replace(/"/g, '""')}"`;
  return "\ufeff" + [COLONNES_IMPORT.join(";"), ...l.map((c) => [c.idCollaborateur, q(c.nom), q(c.prenom), "", "", "", "", "", "", "", "", ""].join(";"))].join("\r\n") + "\r\n";
}

/**
 * Importe un fichier de variables. Tout ou rien : à la moindre erreur, rien n'est enregistré et la liste des anomalies est rendue.
 * Une cellule vide conserve la valeur déjà saisie ; une prime ou des frais de même libellé remplacent la ligne existante (réimporter le même fichier ne double rien).
 */
export async function importerVariables(db: Db, a: Acteur, idPeriode: number, texte: string): Promise<{ ok: true; importes: number } | { ok: false; erreurs: string[] }> {
  if (!rh(a)) return { ok: false, erreurs: ["Action non autorisée."] };
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p || p.moteur !== "complet") return { ok: false, erreurs: ["Période de paie complète introuvable."] };
  if (p.statut !== "en_cours") return { ok: false, erreurs: ["Cette période est validée : l'import n'est plus possible."] };
  const lu = lireImportVariables(texte);
  const erreurs = [...lu.erreurs];
  const payables = new Map((await personnesPayablesReg(db, p.annee, p.mois)).map((c) => [c.idCollaborateur, c]));
  for (const l of lu.lignes) if (!payables.has(l.matricule)) erreurs.push(`Ligne ${l.ligne} : le matricule ${l.matricule} n'est pas payé sur cette période.`);
  if (erreurs.length === 0 && lu.lignes.length === 0) erreurs.push("Aucune valeur à importer : toutes les lignes sont vides.");
  if (erreurs.length) return { ok: false, erreurs };
  const existants = new Map((await db.select().from(paieVariablesReg).where(eq(paieVariablesReg.idPeriode, idPeriode))).map((v) => [v.idCollaborateur, v]));
  class Arret extends Error {}
  try {
    await db.transaction(async (tx) => {
      for (const l of lu.lignes) {
        const v = lireVars(existants.get(l.matricule));
        const lignes = [...v.lignes];
        const poser = (nature: NatureElement, e: { libelle: string; montant: number } | null) => {
          if (!e) return;
          const i = lignes.findIndex((x) => x.nature === nature && x.libelle.toLowerCase() === e.libelle.toLowerCase());
          if (i >= 0) lignes[i] = { nature, ...e }; else lignes.push({ nature, ...e });
        };
        poser("gain_soumis", l.prime); poser("gain_non_soumis", l.frais);
        const r = await enregistrerVariablesReg(tx as unknown as Db, a, idPeriode, l.matricule, {
          ...v, hs25: l.hs25 ?? v.hs25, hs50: l.hs50 ?? v.hs50, hc10: l.hc10 ?? v.hc10, hc25: l.hc25 ?? v.hc25, absNonRemJours: l.absNonRem ?? v.absNonRemJours, lignes, verifie: false,
        });
        if (!r.ok) { const c = payables.get(l.matricule)!; erreurs.push(`Ligne ${l.ligne} (${c.prenom} ${c.nom}) : ${r.erreur}`); }
      }
      if (erreurs.length) throw new Arret();
      await tx.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_variables_importees", objet: String(idPeriode), detail: { lignes: lu.lignes.length } });
    });
  } catch (e) {
    if (e instanceof Arret) return { ok: false, erreurs };
    throw e;
  }
  return { ok: true, importes: lu.lignes.length };
}

// ───────────── Bulletin rectificatif (lot 32) ─────────────
export type RectificationLigne = { id: number; numero: number; motif: string; ecartBrut: number; ecartNet: number; ecartCout: number; creeLe: Date; idDocumentAncien: number | null; idCollaborateur: number };
export async function rectificationsDe(db: Db, a: Acteur, idPeriode: number, idCollaborateur?: number): Promise<RectificationLigne[]> {
  if (!rh(a)) return [];
  const l = await db.select().from(paieRectifications).where(and(eq(paieRectifications.idPeriode, idPeriode), idCollaborateur ? eq(paieRectifications.idCollaborateur, idCollaborateur) : undefined)).orderBy(asc(paieRectifications.id));
  return l.map((x) => ({ id: x.id, numero: x.numero, motif: x.motif, ecartBrut: N(x.ecartBrut), ecartNet: N(x.ecartNet), ecartCout: N(x.ecartCout), creeLe: x.creeLe, idDocumentAncien: x.idDocumentAncien, idCollaborateur: x.idCollaborateur }));
}

/**
 * Émet un bulletin rectificatif (« annule et remplace ») pour un bulletin déjà validé : les variables corrigées sont recalculées
 * avec les paramètres figés à la validation, l'ancien bulletin est conservé et marqué annulé, les écarts sont tracés.
 * Possible seulement sur le dernier bulletin validé de la personne : au-delà, les cumuls des mois suivants seraient faux
 * et la correction doit passer par une ligne de régularisation sur la paie en cours.
 */
export async function rectifierBulletin(db: Db, a: Acteur, idPeriode: number, idCollaborateur: number, v: VariablesSaisie, motif: string): Promise<Resultat<{ numero: number; ecartNet: number; ecartBrut: number }>> {
  if (!rh(a)) return echec("Action non autorisée.");
  const m = motif.trim().slice(0, 300);
  if (m.length < 5) return echec("Indiquez le motif de la rectification (5 caractères au moins).");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p || p.moteur !== "complet") return echec("Période de paie complète introuvable.");
  if (p.statut !== "validee") return echec("Cette période n'est pas validée : corrigez simplement la saisie.");
  const [b] = await db.select().from(paieBulletins).where(and(eq(paieBulletins.idPeriode, idPeriode), eq(paieBulletins.idCollaborateur, idCollaborateur)));
  if (!b) return echec("Aucun bulletin pour ce collaborateur sur cette période.");
  const [plusRecent] = await db.select({ annee: paiePeriodes.annee, mois: paiePeriodes.mois }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
    .where(and(eq(paieBulletins.idCollaborateur, idCollaborateur), eq(paiePeriodes.statut, "validee"), or(gt(paiePeriodes.annee, p.annee), and(eq(paiePeriodes.annee, p.annee), gt(paiePeriodes.mois, p.mois))))).limit(1);
  if (plusRecent) return echec(`Un bulletin plus récent est déjà validé (${libelleMois(plusRecent.annee, plusRecent.mois)}) : la correction doit passer par une ligne de régularisation sur la paie en cours, pas par un bulletin rectificatif.`);
  const errV = erreurVariables(p, v);
  if (errV) return echec(errV);
  const fige = p.parametres as { param?: ParamReg; emp?: EntreprisePaie } | null;
  const param = fige?.param ?? await getParamReg(db), emp = fige?.emp ?? await getEntreprisePaie(db);
  // Retenues sur le net : on reprend exactement ce qui a été prélevé à la validation (jamais de second prélèvement)
  const prel = await db.select({ id: paieRetenues.id, type: paieRetenues.type, libelle: paieRetenues.libelle, montant: paieRetenuesPrelevements.montant }).from(paieRetenuesPrelevements)
    .innerJoin(paieRetenues, eq(paieRetenues.id, paieRetenuesPrelevements.idRetenue)).where(and(eq(paieRetenuesPrelevements.idPeriode, idPeriode), eq(paieRetenues.idCollaborateur, idCollaborateur)));
  const figees = new Map([[idCollaborateur, prel.map((x) => ({ id: x.id, type: x.type as RetenueActive["type"], libelle: x.libelle, mensualite: N(x.montant), reste: N(x.montant) }))]]);
  const calc = await calculerPeriode(db, idPeriode, param, [idCollaborateur], { retenuesFigees: figees, variables: new Map([[idCollaborateur, v]]) });
  const l = calc?.lignes[0];
  if (!l) return echec("Ce collaborateur n'est plus payable sur cette période.");
  const bloquants = l.controles.filter((c) => c.niveau === "erreur");
  if (bloquants.length) return echec(`Rectification impossible : ${bloquants.map((c) => c.message).join(" ; ")}`);
  const ancien = b.detail as ResultatReg, r = l.resultat, t = r.totaux, c = l.c;
  const ecart = (x: number, y: number) => Math.round((x - y) * 100) / 100;
  const ecartBrut = ecart(t.brut, ancien.totaux.brut), ecartNet = ecart(t.netAPayer, ancien.totaux.netAPayer), ecartCout = ecart(t.coutEmployeur, ancien.totaux.coutEmployeur);
  if (JSON.stringify(ancien.remuneration) === JSON.stringify(r.remuneration) && JSON.stringify(ancien.netLignes) === JSON.stringify(r.netLignes) && ecartNet === 0 && ecartCout === 0) return echec("Aucune différence avec le bulletin actuel : rien à rectifier.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(paieRectifications).where(and(eq(paieRectifications.idPeriode, idPeriode), eq(paieRectifications.idCollaborateur, idCollaborateur)));
  const numero = Number(n) + 1;
  const entreprise = await getEntreprise(db);
  const debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
  const pdf = Buffer.from(await genererBulletinRegPdf({
    libellePeriode: `${libelleMois(p.annee, p.mois)} - rectificatif n° ${numero} (annule et remplace)`, debut, fin, idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste, classification: c.niveauClassification,
    typeContrat: c.typeContrat, service: c.codeService, dateEmbauche: c.dateEmbauche, categorie: l.categorie, tauxTemps: N(c.tauxTempsTravail), numeroSecu: l.dossier?.numeroSecu ?? "",
    iban: l.dossier?.iban ?? "", modePaiement: l.dossier?.modePaiement ?? "virement", resultat: r, calendrier: l.calendrier, adresse: (await adresses(db, [idCollaborateur])).get(idCollaborateur) ?? null,
  }, entreprise, emp));
  await db.transaction(async (tx) => {
    if (b.idDocument) {
      const [d] = await tx.select({ nom: documents.nomFichier }).from(documents).where(eq(documents.id, b.idDocument));
      if (d && !/annulé/.test(d.nom)) await tx.update(documents).set({ nomFichier: d.nom.replace(/\.pdf$/i, "") + " (annulé et remplacé).pdf" }).where(eq(documents.id, b.idDocument));
    }
    const [doc] = await tx.insert(documents).values({
      idCollaborateur, categorie: "Bulletin de paie", nomFichier: `Bulletin ${p.annee}-${String(p.mois).padStart(2, "0")} - ${c.prenom} ${c.nom} - rectificatif ${numero}.pdf`.replace(/[\\/"]/g, "_"),
      typeMime: "application/pdf", tailleOctets: pdf.length, contenu: pdf, genere: true, idDeposant: a.idUtilisateur,
    }).returning({ id: documents.id });
    await tx.insert(paieRectifications).values({ idPeriode, idCollaborateur, numero, motif: m, ancienDetail: ancien, idDocumentAncien: b.idDocument, ecartBrut: String(ecartBrut), ecartNet: String(ecartNet), ecartCout: String(ecartCout), idUtilisateur: a.idUtilisateur });
    const mut = r.cotisations.find((x) => x.code === "MUTUELLE")?.montantSal ?? 0;
    await tx.update(paieBulletins).set({ detail: r, brutTotal: String(t.brut), cotisationsSalariales: String(t.cotisationsSalariales), mutuelle: String(mut), netAPayer: String(t.netAPayer), cotisationsPatronales: String(t.cotisationsPatronales), coutEmployeur: String(t.coutEmployeur), idDocument: doc.id }).where(eq(paieBulletins.id, b.id));
    const val = {
      idPeriode, idCollaborateur, hs25: String(v.hs25), hs50: String(v.hs50), hc10: String(v.hc10), hc25: String(v.hc25), absNonRemJours: String(v.absNonRemJours),
      maladieJoursOuvres: String(v.maladie.joursOuvres), maladieJoursIndemnises: String(v.maladie.joursIndemnises), maladieCarence: String(v.maladie.joursCarence),
      maladieMaintienPct: v.maladie.maintienPct === null ? null : String(v.maladie.maintienPct),
      lignes: v.lignes.map((x) => ({ nature: x.nature, libelle: x.libelle.trim().slice(0, 80), montant: x.montant })), verifie: true, commentaire: v.commentaire.trim().slice(0, 300) || null,
    };
    await tx.insert(paieVariablesReg).values(val).onConflictDoUpdate({ target: [paieVariablesReg.idPeriode, paieVariablesReg.idCollaborateur], set: val });
    // Congés acquis : ajustés de l'écart (une absence corrigée change les droits du mois)
    const [acq] = await tx.select().from(congesAcquisitions).where(and(eq(congesAcquisitions.idPeriode, idPeriode), eq(congesAcquisitions.idCollaborateur, idCollaborateur)));
    if (acq) {
      const dCp = r1((r.compteurs.cpAcquis ?? 0) - N(acq.cp)), dRtt = r1((r.compteurs.rttAcquis ?? 0) - N(acq.rtt));
      await tx.update(congesAcquisitions).set({ cp: String(r.compteurs.cpAcquis ?? 0), rtt: String(r.compteurs.rttAcquis ?? 0), cpCredite: String(r1(N(acq.cpCredite) + dCp)), rttCredite: String(r1(N(acq.rttCredite) + dRtt)) }).where(eq(congesAcquisitions.id, acq.id));
      if (dCp !== 0 || dRtt !== 0) await tx.update(collaborateurs).set({ soldeCp: sql`${collaborateurs.soldeCp} + ${String(dCp)}::numeric`, soldeRtt: sql`${collaborateurs.soldeRtt} + ${String(dRtt)}::numeric` }).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
    }
    await tx.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_bulletin_rectifie", objet: String(idCollaborateur), detail: { idPeriode, numero, ecartBrut, ecartNet } });
  });
  try {
    const { notifier, utilisateursDeCollaborateurs } = await import("./notifications-db");
    await notifier(db, await utilisateursDeCollaborateurs(db, [idCollaborateur]), { titre: `Votre bulletin de ${libelleMois(p.annee, p.mois)} a été rectifié`, message: "Un bulletin rectificatif remplace le précédent dans votre dossier.", lien: `/collaborateurs/${idCollaborateur}` });
  } catch { /* sans effet */ }
  return { ok: true, numero, ecartNet, ecartBrut };
}

export { formaterIban, ajouterJours };

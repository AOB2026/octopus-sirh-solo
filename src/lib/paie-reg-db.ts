import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, documents, journalAudit, paieBulletins, paieDossiers, paieElements, paiePeriodes, paieVariablesReg, parametres } from "@/db/schema";
import { ajouterJours, compterJoursOuvres, joursOuvresDansBornes } from "./gta";
import type { Acteur, Resultat } from "./gta-db";
import { getEntreprise } from "./parametres";
import { dernierJour, libelleMois, premierJour } from "./paie";
import {
  calculerBulletinReg, categorieDe, CUMULS_VIDES, PARAM_REG_DEFAUT, VARIABLES_REG_VIDES, verifierParamReg,
  type Cumuls, type ElementRecurrent, type NatureElement, type ParamReg, type ResultatReg, type SalarieReg, type VariableLigne, type VariablesReg,
} from "./paie-reglementaire";
import { DOSSIER_PAR_DEFAUT, formaterIban, manquesDossier, verifierDossier, compacter, type DossierPaie } from "./paie-admin";
import { genererBulletinRegPdf } from "./bulletin-reg-pdf";
import { appliquerRetenues, type RetenueAppliquee } from "./paie-solde";
import { enregistrerPrelevements, retenuesActives } from "./paie-retenues-db";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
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
const lireVars = (v?: typeof paieVariablesReg.$inferSelect): VariablesSaisie => v ? ({
  hs25: N(v.hs25), hs50: N(v.hs50), hc10: N(v.hc10), hc25: N(v.hc25), absNonRemJours: N(v.absNonRemJours),
  maladie: { joursOuvres: N(v.maladieJoursOuvres), joursIndemnises: N(v.maladieJoursIndemnises), joursCarence: N(v.maladieCarence), maintienPct: v.maladieMaintienPct === null ? null : N(v.maladieMaintienPct) },
  lignes: (v.lignes as VariableLigne[]) ?? [], verifie: v.verifie, commentaire: v.commentaire ?? "",
}) : ({ ...VARIABLES_REG_VIDES, maladie: { ...VARIABLES_REG_VIDES.maladie }, lignes: [], verifie: false, commentaire: "" });

export type Controle = { niveau: "erreur" | "avertissement"; message: string };
export type LigneAgent = {
  c: typeof collaborateurs.$inferSelect; dossier: DossierPaie | null; categorie: SalarieReg["categorie"]; elements: ElementRecurrent[]; variables: VariablesSaisie;
  resultat: ResultatReg; controles: Controle[]; netPrecedent: number | null; retenues: RetenueAppliquee[];
};

function controler(l: Omit<LigneAgent, "controles">, vars: VariablesSaisie, p: ParamReg): Controle[] {
  const ctl: Controle[] = [];
  const t = l.resultat.totaux;
  if (t.netAPayer < 0) ctl.push({ niveau: "erreur", message: "Net à payer négatif." });
  if (t.brut <= 0) ctl.push({ niveau: "erreur", message: "Brut nul ou négatif." });
  for (const a of l.resultat.alertes) if (!/négatif/.test(a)) ctl.push({ niveau: "avertissement", message: a });
  const man = manquesDossier(l.dossier).filter((m) => !/taux neutre/.test(m));
  if (!l.dossier) ctl.push({ niveau: "avertissement", message: "Dossier de paie non créé : valeurs par défaut utilisées (taux neutre, mutuelle…)." });
  else if (man.length) ctl.push({ niveau: "avertissement", message: `Dossier incomplet : ${man.join(", ")}.` });
  if (l.netPrecedent && l.netPrecedent > 0 && Math.abs(t.netAPayer - l.netPrecedent) / l.netPrecedent > 0.2) ctl.push({ niveau: "avertissement", message: `Net à payer en écart de plus de 20 % avec le mois précédent (${l.netPrecedent.toFixed(2).replace(".", ",")} €).` });
  if (/dirigeant/i.test(l.c.niveauClassification) && (vars.hs25 + vars.hs50 > 0)) ctl.push({ niveau: "avertissement", message: "Heures supplémentaires saisies pour un cadre dirigeant (non éligible en principe)." });
  if (l.categorie === "stagiaire" && t.brut > 0 && l.c.typeContrat !== "Stage") ctl.push({ niveau: "avertissement", message: "Catégorie « stagiaire » sur un contrat qui n'est pas un stage." });
  if (t.heures > 0 && vars.hs25 + vars.hs50 + vars.hc10 + vars.hc25 > p.heuresSup.contingent / 4) ctl.push({ niveau: "avertissement", message: "Volume d'heures supplémentaires très élevé sur le mois (contrôler la saisie)." });
  return ctl;
}

/** Calcule tous les bulletins d'une période (aperçu avant validation, ou base de la validation). */
export async function calculerPeriode(db: Db, idPeriode: number, param?: ParamReg, filtre?: number[]): Promise<{ periode: typeof paiePeriodes.$inferSelect; lignes: LigneAgent[] } | null> {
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
  const netsPrec = new Map<number, number>();
  const tous = await db.select({ id: paieBulletins.idCollaborateur, net: paieBulletins.netAPayer, annee: paiePeriodes.annee, mois: paiePeriodes.mois }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
    .where(and(inArray(paieBulletins.idCollaborateur, ids), eq(paiePeriodes.statut, "validee"), or(lt(paiePeriodes.annee, periode.annee), and(eq(paiePeriodes.annee, periode.annee), lt(paiePeriodes.mois, periode.mois)))))
    .orderBy(asc(paiePeriodes.annee), asc(paiePeriodes.mois));
  for (const b of tous) netsPrec.set(b.id, N(b.net));
  const actives = await retenuesActives(db, ids, fin);

  const lignes: LigneAgent[] = personnes.map((c) => {
    const dos = versDossier(dossiers.get(c.idCollaborateur));
    const categorie = (dos?.categorie as SalarieReg["categorie"]) || categorieDe(c.typeContrat, c.niveauClassification);
    const elements: ElementRecurrent[] = els.filter((e) => e.idCollaborateur === c.idCollaborateur).map((e) => ({ code: `REC${e.id}`, libelle: e.libelle, nature: e.nature as NatureElement, mode: e.mode as ElementRecurrent["mode"], valeur: N(e.valeur) }));
    const variables = lireVars(vars.get(c.idCollaborateur));
    const defautSansMutuelle = categorie === "apprenti" || categorie === "stagiaire";
    const salarie: SalarieReg = {
      id: c.idCollaborateur, categorie, typeContrat: c.typeContrat, salaireBase: N(c.salaireBrutMensuel), tauxTemps: N(c.tauxTempsTravail),
      dateEmbauche: c.dateEmbauche, dateFinContrat: c.dateFinContrat, dateSortie: c.dateSortie,
      mutuelle: dos ? dos.mutuelle : defautSansMutuelle ? "dispense" : "affilie", prevoyance: dos ? dos.prevoyance : true,
      pas: dos ? { mode: dos.pasMode, taux: dos.pasTaux } : { mode: "neutre", taux: 0 },
      abonnementTransport: dos?.abonnementTransport ?? 0, tickets: dos ? dos.titresRestaurant : categorie !== "stagiaire", soldeCp: N(c.soldeCp), soldeRtt: N(c.soldeRtt),
    };
    const cumuls: Cumuls = (dernierParPersonne.get(c.idCollaborateur)?.detail as { cumuls?: Cumuls } | null)?.cumuls ?? CUMULS_VIDES;
    const entree = { annee: periode.annee, mois: periode.mois, debut, fin, salarie, recurrents: elements, variables, cumuls };
    let resultat = calculerBulletinReg(entree, p);
    // Retenues sur le net (acomptes, avances, saisies, pensions) : montants plafonnés selon le net disponible et la quotité saisissable
    const retenues = appliquerRetenues(actives.get(c.idCollaborateur) ?? [], resultat.totaux.netAPayer);
    if (retenues.length) resultat = calculerBulletinReg({ ...entree, variables: { ...variables, lignes: [...variables.lignes, ...retenues.map((x) => ({ nature: "retenue_nette" as NatureElement, libelle: x.libelle, montant: x.montant }))] } }, p);
    const base = { c, dossier: dos, categorie, elements, variables, resultat, netPrecedent: netsPrec.get(c.idCollaborateur) ?? null, retenues };
    return { ...base, controles: controler(base, variables, p) };
  });
  return { periode, lignes };
}

export async function ouvrirPeriodeComplete(db: Db, a: Acteur, annee: number, mois: number) {
  const { ouvrirPeriode } = await import("./paie-db");
  return ouvrirPeriode(db, a, annee, mois, "complet");
}

export async function enregistrerVariablesReg(db: Db, a: Acteur, idPeriode: number, idCollaborateur: number, v: VariablesSaisie): Promise<Resultat> {
  if (!rh(a)) return echec("Action non autorisée.");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p) return echec("Période introuvable.");
  if (p.moteur !== "complet") return echec("Cette période utilise la paie simplifiée.");
  if (p.statut !== "en_cours") return echec("Cette période est validée : les variables ne sont plus modifiables.");
  const payables = await personnesPayablesReg(db, p.annee, p.mois);
  if (!payables.some((c) => c.idCollaborateur === idCollaborateur)) return echec("Ce collaborateur n'est pas payé sur cette période.");
  const dans = (x: number, min: number, max: number) => Number.isFinite(x) && x >= min && x <= max;
  const jo = compterJoursOuvres(premierJour(p.annee, p.mois), dernierJour(p.annee, p.mois));
  const jc = new Date(Date.UTC(p.annee, p.mois, 0)).getUTCDate();
  if (!dans(v.hs25, 0, 200) || !dans(v.hs50, 0, 200) || !dans(v.hc10, 0, 200) || !dans(v.hc25, 0, 200)) return echec("Heures supplémentaires ou complémentaires : entre 0 et 200.");
  if (!dans(v.absNonRemJours, 0, jo)) return echec(`Jours d'absence non rémunérée : entre 0 et ${jo} (jours ouvrés du mois).`);
  if (!dans(v.maladie.joursOuvres, 0, jo)) return echec(`Jours ouvrés d'absence maladie : entre 0 et ${jo}.`);
  if (!dans(v.maladie.joursIndemnises, 0, jc) || !dans(v.maladie.joursCarence, 0, jc)) return echec(`Jours d'arrêt maladie : entre 0 et ${jc} (jours calendaires du mois).`);
  if (v.maladie.maintienPct !== null && !dans(v.maladie.maintienPct, 0, 100)) return echec("Taux de maintien de salaire : entre 0 et 100 %.");
  if (v.lignes.length > 20) return echec("20 lignes ponctuelles au maximum par bulletin.");
  for (const l of v.lignes) {
    if (!NATURES.includes(l.nature)) return echec("Nature de ligne inconnue.");
    if (!l.libelle.trim()) return echec("Chaque ligne ponctuelle doit avoir un libellé.");
    if (!dans(l.montant, 0.01, 1_000_000)) return echec(`Montant invalide pour « ${l.libelle} ».`);
  }
  const val = {
    idPeriode, idCollaborateur, hs25: String(v.hs25), hs50: String(v.hs50), hc10: String(v.hc10), hc25: String(v.hc25), absNonRemJours: String(v.absNonRemJours),
    maladieJoursOuvres: String(v.maladie.joursOuvres), maladieJoursIndemnises: String(v.maladie.joursIndemnises), maladieCarence: String(v.maladie.joursCarence),
    maladieMaintienPct: v.maladie.maintienPct === null ? null : String(v.maladie.maintienPct),
    lignes: v.lignes.map((l) => ({ nature: l.nature, libelle: l.libelle.trim().slice(0, 80), montant: l.montant })), verifie: v.verifie, commentaire: v.commentaire.trim().slice(0, 300) || null,
  };
  await db.insert(paieVariablesReg).values(val).onConflictDoUpdate({ target: [paieVariablesReg.idPeriode, paieVariablesReg.idCollaborateur], set: val });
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
    await db.insert(paieVariablesReg).values({ idPeriode, idCollaborateur: id, ...set }).onConflictDoUpdate({ target: [paieVariablesReg.idPeriode, paieVariablesReg.idCollaborateur], set });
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
  const bloquants = calc.lignes.flatMap((l) => l.controles.filter((c) => c.niveau === "erreur").map((c) => `${l.c.prenom} ${l.c.nom} : ${c.message}`));
  if (bloquants.length) return echec(`Validation impossible, ${bloquants.length} anomalie${bloquants.length > 1 ? "s" : ""} bloquante${bloquants.length > 1 ? "s" : ""} : ${bloquants.slice(0, 3).join(" ; ")}${bloquants.length > 3 ? " …" : ""}`);
  const p = calc.periode, debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
  const avertissements = calc.lignes.reduce((n, l) => n + l.controles.length, 0);
  try {
    const res = await db.transaction(async (tx) => {
      const pris = await tx.update(paiePeriodes).set({ statut: "validee", valideeLe: new Date(), parametres: { moteur: "complet", param, emp } }).where(and(eq(paiePeriodes.id, idPeriode), eq(paiePeriodes.statut, "en_cours"))).returning();
      if (!pris.length) throw new Erreur("Période introuvable ou déjà validée.");
      for (const l of calc.lignes) {
        const r = l.resultat, c = l.c, t = r.totaux;
        const pdf = await genererBulletinRegPdf({
          libellePeriode: libelleMois(p.annee, p.mois), debut, fin, idCollaborateur: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste, classification: c.niveauClassification,
          typeContrat: c.typeContrat, service: c.codeService, dateEmbauche: c.dateEmbauche, categorie: l.categorie, tauxTemps: N(c.tauxTempsTravail), numeroSecu: l.dossier?.numeroSecu ?? "",
          iban: l.dossier?.iban ?? "", modePaiement: l.dossier?.modePaiement ?? "virement", resultat: r,
        }, entreprise, emp);
        const contenu = Buffer.from(pdf);
        const [doc] = await tx.insert(documents).values({
          idCollaborateur: c.idCollaborateur, categorie: "Bulletin de paie", nomFichier: `Bulletin ${p.annee}-${String(p.mois).padStart(2, "0")} - ${c.prenom} ${c.nom}.pdf`.replace(/[\\/"]/g, "_"),
          typeMime: "application/pdf", tailleOctets: contenu.length, contenu, genere: true, idDeposant: a.idUtilisateur,
        }).returning({ id: documents.id });
        const mut = r.cotisations.find((x) => x.code === "MUTUELLE")?.montantSal ?? 0;
        await tx.insert(paieBulletins).values({
          idPeriode, idCollaborateur: c.idCollaborateur, codeService: c.codeService, classification: c.niveauClassification, lignes: [], moteur: "complet", detail: r,
          brutTotal: String(t.brut), cotisationsSalariales: String(t.cotisationsSalariales), mutuelle: String(mut), netAPayer: String(t.netAPayer),
          cotisationsPatronales: String(t.cotisationsPatronales), coutEmployeur: String(t.coutEmployeur), idDocument: doc.id,
        });
        await enregistrerPrelevements(tx, idPeriode, l.retenues);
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
    return res;
  } catch (e) {
    if (e instanceof Erreur) return echec(e.message);
    throw e;
  }
}

export { formaterIban, ajouterJours };

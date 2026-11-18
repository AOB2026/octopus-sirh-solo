import { ancienneteEnMois, compterJoursOuvres } from "./gta";

/**
 * Moteur de paie RÉGLEMENTAIRE (millésime 2026) : calcul du bulletin à la française, ligne par ligne.
 *
 * Il reprend la mécanique d'un logiciel de paie : assiettes et tranches par rapport au plafond de la Sécurité sociale,
 * cotisations salariales et patronales par organisme, CSG/CRDS, réduction générale dégressive unique (RGDU),
 * heures supplémentaires (réduction salariale, exonération fiscale, déduction forfaitaire), absences et indemnités
 * journalières (subrogation), avantages en nature, titres-restaurant, frais de transport, mutuelle et prévoyance,
 * prélèvement à la source (taux personnalisé ou grille neutre), net imposable, net social, cumuls annuels, coût employeur.
 *
 * Tous les taux sont des PARAMÈTRES (page « Paramètres de paie ») : ils sont figés dans la période à la validation.
 * Limites assumées : réduction générale régularisée progressivement sur le cumul annuel (pas de traitement des changements de taux en cours d'année), assiettes spécifiques (forfait jours,
 * VRP, intermittents, DOM) non gérées, taux de prévoyance et de mutuelle fictifs (à remplacer par ceux du contrat collectif).
 * Calcul en euros arrondis au centime à chaque ligne.
 */

export type Categorie = "non_cadre" | "cadre" | "apprenti" | "stagiaire";
export const LIBELLE_CATEGORIE: Record<Categorie, string> = { non_cadre: "Non-cadre", cadre: "Cadre", apprenti: "Alternant(e) / apprenti(e)", stagiaire: "Stagiaire" };

export function categorieDe(typeContrat: string, classification: string): Categorie {
  if (typeContrat === "Stage") return "stagiaire";
  if (typeContrat === "Alternance") return "apprenti";
  return /cadre/i.test(classification) ? "cadre" : "non_cadre";
}

// ───────────── Paramètres ─────────────
export type Assiette = "totalite" | "t1" | "t2" | "t1t2" | "plafond4" | "csg";
export type Cotisation = {
  code: string; libelle: string; risque: string; organisme: string; assiette: Assiette;
  sal: number; pat: number;               // taux en %
  cible: "tous" | "cadre";
  deductible: boolean;                    // part salariale déductible du revenu imposable
  rgdu: boolean;                          // part patronale comprise dans le périmètre de la réduction générale
  condition?: "effectif50" | "moins50" | "si_superieur_pmss";
  actif: boolean;
};

export type ParamReg = {
  millesime: number;
  pmss: number; plafondHoraireSS: number; heuresLegales: number;
  smicHoraire: number;            // SMIC en vigueur : contrôle du salaire minimum
  smicHoraireRgdu: number;        // valeur du SMIC retenue pour la RGDU (gelée en cours d'année)
  effectif50: boolean;            // 50 salariés et plus
  atmp: number;                   // taux d'accidents du travail propre à l'établissement
  rgdu: { tmin: number; tdelta: number; puissance: number; actif: boolean; regularisation?: "progressive" | "mensuelle" }; // progressive (défaut) : réduction recalculée chaque mois sur le cumul annuel
  conges?: { acquisitionAuto: boolean; cpJoursParMois: number };
  calendrier?: { affichage: "toujours" | "si_absence" | "jamais" }; // calendrier mensuel sur le bulletin (lot 33)
  controles?: SeuilsControles; // seuils des contrôles de paie (lot 35) // acquisition des congés à la validation de la paie (2,08 jours ouvrés par mois par défaut)
  mutuelle: { cotisationMensuelle: number; partEmployeur: number };  // forfait mensuel par salarié, part employeur en %
  ticket: { valeur: number; partEmployeur: number; plafondExoneration: number };
  transportPct: number;           // prise en charge de l'abonnement de transports publics (50 % minimum)
  paliersAnciennete: { annees: number; pourcent: number }[];
  heuresSup: { reductionSalariale: number; deductionForfaitaire: number; plafondExoFiscale: number; contingent: number };
  maladie: { carenceJours: number; maintienPct: number };
  apprentiFranchiseSmicPct: number;  // part de SMIC exonérée de cotisations salariales pour les apprentis
  stageGratificationPctPlafond: number; // 15 % du plafond horaire
  cotisations: Cotisation[];
};

/** Seuils des contrôles de paie (lot 35), modulables par catégorie de salariés. */
export type SeuilsBase = { variationBrutPct: number; variationNetPct: number; primeMax: number; absenceLongueJours: number; heuresSupMax: number };
export type SeuilsControles = SeuilsBase & {
  minimaBloquants: boolean;            // salaire sous le minimum applicable : bloquant (sinon alerte). Les minima marqués fictifs restent en alerte.
  dossierModifieJours: number;         // dossier de paie (RIB…) modifié moins de N jours avant la fin du mois
  parCategorie: Partial<Record<Categorie, Partial<SeuilsBase>>>;
};
export const SEUILS_DEFAUT: SeuilsControles = { variationBrutPct: 15, variationNetPct: 20, primeMax: 2000, absenceLongueJours: 15, heuresSupMax: 55, minimaBloquants: false, dossierModifieJours: 5, parCategorie: {} };
export function seuilsPour(p: Pick<ParamReg, "controles" | "heuresSup">, c: Categorie): SeuilsControles {
  const s = { ...SEUILS_DEFAUT, heuresSupMax: p.heuresSup.contingent / 4, ...(p.controles ?? {}) };
  return { ...s, ...(s.parCategorie?.[c] ?? {}) };
}

const C = (code: string, libelle: string, risque: string, organisme: string, assiette: Assiette, sal: number, pat: number, o: Partial<Cotisation> = {}): Cotisation =>
  ({ code, libelle, risque, organisme, assiette, sal, pat, cible: "tous", deductible: true, rgdu: false, actif: true, ...o });

export const COTISATIONS_2026: Cotisation[] = [
  C("MALADIE", "Sécurité sociale - Maladie, maternité, invalidité, décès", "Santé", "URSSAF", "totalite", 0, 13, { rgdu: true }),
  C("AT", "Accidents du travail - Maladies professionnelles", "Accidents du travail", "URSSAF", "totalite", 0, 1.2, { rgdu: true }),
  C("VIEIL_PLAF", "Sécurité sociale - Vieillesse plafonnée", "Retraite", "URSSAF", "t1", 6.9, 8.55, { rgdu: true }),
  C("VIEIL_DEPLAF", "Sécurité sociale - Vieillesse déplafonnée", "Retraite", "URSSAF", "totalite", 0.4, 2.11, { rgdu: true }),
  C("AF", "Allocations familiales", "Famille", "URSSAF", "totalite", 0, 5.25, { rgdu: true }),
  C("CSA", "Contribution solidarité autonomie", "Autres contributions", "URSSAF", "totalite", 0, 0.3, { rgdu: true }),
  C("FNAL", "FNAL - Fonds national d'aide au logement (50 salariés et plus)", "Autres contributions", "URSSAF", "totalite", 0, 0.5, { rgdu: true, condition: "effectif50" }),
  C("FNAL10", "FNAL - Fonds national d'aide au logement (moins de 50 salariés)", "Autres contributions", "URSSAF", "t1", 0, 0.1, { rgdu: true, condition: "moins50" }),
  C("VM", "Versement mobilité", "Autres contributions", "URSSAF", "totalite", 0, 2.95),
  C("CHOMAGE", "Assurance chômage", "Chômage", "France Travail", "plafond4", 0, 4.05, { rgdu: true }),
  C("AGS", "Cotisation AGS (garantie des salaires)", "Chômage", "France Travail", "plafond4", 0, 0.2),
  C("ARRCO_T1", "Retraite complémentaire Agirc-Arrco - Tranche 1", "Retraite", "Agirc-Arrco", "t1", 3.15, 4.72, { rgdu: true }),
  C("ARRCO_T2", "Retraite complémentaire Agirc-Arrco - Tranche 2", "Retraite", "Agirc-Arrco", "t2", 8.64, 12.95, { rgdu: true }),
  C("CEG_T1", "Contribution d'équilibre général - Tranche 1", "Retraite", "Agirc-Arrco", "t1", 0.86, 1.29, { rgdu: true }),
  C("CEG_T2", "Contribution d'équilibre général - Tranche 2", "Retraite", "Agirc-Arrco", "t2", 1.08, 1.62, { rgdu: true }),
  C("CET", "Contribution d'équilibre technique", "Retraite", "Agirc-Arrco", "t1t2", 0.14, 0.21, { rgdu: true, condition: "si_superieur_pmss" }),
  C("APEC", "APEC (cadres)", "Autres", "APEC", "plafond4", 0.024, 0.036, { cible: "cadre" }),
  C("PREV_CADRE", "Prévoyance cadres (obligation conventionnelle)", "Prévoyance", "Organisme de prévoyance", "t1", 0, 1.5, { cible: "cadre" }),
  C("PREV_COMP", "Prévoyance complémentaire (contrat collectif)", "Prévoyance", "Organisme de prévoyance", "t1t2", 0.35, 0.45),
  C("FORMATION", "Contribution unique à la formation professionnelle", "Autres contributions", "URSSAF", "totalite", 0, 1),
  C("TAXE_APPR", "Taxe d'apprentissage", "Autres contributions", "URSSAF", "totalite", 0, 0.68),
  C("PEEC", "Participation des employeurs à l'effort de construction", "Autres contributions", "URSSAF", "totalite", 0, 0.45, { condition: "effectif50" }),
  C("DIALOGUE", "Contribution au dialogue social", "Autres contributions", "URSSAF", "totalite", 0, 0.016),
  // CSG/CRDS : assiette spécifique (98,25 % du brut et des contributions patronales de prévoyance, sans abattement au-delà de 4 plafonds)
  C("CSG_DED", "CSG déductible de l'impôt sur le revenu", "CSG / CRDS", "URSSAF", "csg", 6.8, 0, { deductible: true }),
  C("CSG_NONDED", "CSG non déductible de l'impôt sur le revenu", "CSG / CRDS", "URSSAF", "csg", 2.4, 0, { deductible: false }),
  C("CRDS", "CRDS non déductible de l'impôt sur le revenu", "CSG / CRDS", "URSSAF", "csg", 0.5, 0, { deductible: false }),
];

export const PARAM_REG_DEFAUT: ParamReg = {
  millesime: 2026,
  pmss: 4005, plafondHoraireSS: 30, heuresLegales: 151.67,
  smicHoraire: 12.31, smicHoraireRgdu: 12.02,
  effectif50: true, atmp: 1.2,
  rgdu: { tmin: 0.02, tdelta: 0.3821, puissance: 1.75, actif: true },
  mutuelle: { cotisationMensuelle: 50, partEmployeur: 50 },
  ticket: { valeur: 9, partEmployeur: 60, plafondExoneration: 7.5 },
  transportPct: 50,
  paliersAnciennete: [{ annees: 3, pourcent: 1 }, { annees: 5, pourcent: 2 }, { annees: 10, pourcent: 3 }, { annees: 15, pourcent: 4 }],
  heuresSup: { reductionSalariale: 11.31, deductionForfaitaire: 0.5, plafondExoFiscale: 7500, contingent: 220 },
  maladie: { carenceJours: 3, maintienPct: 90 },
  apprentiFranchiseSmicPct: 50, stageGratificationPctPlafond: 15,
  cotisations: COTISATIONS_2026,
};

/** Grille de taux neutre du prélèvement à la source (métropole), applicable au 1er mai 2026 : [seuil mensuel inclus, taux %]. */
export const GRILLE_TAUX_NEUTRE: [number, number][] = [
  [0, 0], [1635, 0.5], [1698, 1.3], [1807, 2.1], [1928, 2.9], [2060, 3.5], [2170, 4.1], [2315, 5.3], [2738, 7.5], [3135, 9.9],
  [3571, 11.9], [4019, 13.8], [4690, 15.8], [5624, 17.9], [7037, 20], [8789, 24], [12200, 28], [16523, 33], [25937, 38], [55558, 43],
];
export function tauxNeutre(baseMensuelle: number): number {
  let t = 0;
  for (const [seuil, taux] of GRILLE_TAUX_NEUTRE) if (baseMensuelle >= seuil) t = taux;
  return t;
}

/** Erreurs de saisie lisibles sur un jeu de paramètres. */
export function verifierParamReg(p: ParamReg): string[] {
  const e: string[] = [];
  const pos = (v: number, n: string, max = 1_000_000) => { if (!Number.isFinite(v) || v < 0 || v > max) e.push(`${n} : valeur positive attendue.`); };
  const pct = (v: number, n: string) => { if (!Number.isFinite(v) || v < 0 || v > 100) e.push(`${n} : pourcentage entre 0 et 100 attendu.`); };
  pos(p.pmss, "Plafond mensuel de la Sécurité sociale"); pos(p.smicHoraire, "SMIC horaire", 100); pos(p.smicHoraireRgdu, "SMIC horaire (réduction générale)", 100);
  if (!(p.heuresLegales >= 100 && p.heuresLegales <= 200)) e.push("Heures mensuelles : entre 100 et 200 attendues.");
  pct(p.atmp, "Taux d'accidents du travail"); pct(p.mutuelle.partEmployeur, "Part employeur de la mutuelle"); pct(p.ticket.partEmployeur, "Part employeur des titres-restaurant");
  pos(p.mutuelle.cotisationMensuelle, "Cotisation mutuelle", 10000); pos(p.ticket.valeur, "Valeur du titre-restaurant", 100); pos(p.ticket.plafondExoneration, "Plafond d'exonération du titre-restaurant", 100);
  if (p.mutuelle.partEmployeur < 50) e.push("Mutuelle : la part employeur ne peut pas être inférieure à 50 % (obligation légale).");
  if (p.transportPct < 50 || p.transportPct > 100) e.push("Transport : la prise en charge est d'au moins 50 % et au plus 100 %.");
  pct(p.heuresSup.reductionSalariale, "Réduction salariale sur heures supplémentaires");
  for (const c of p.cotisations) { if (!(c.sal >= 0 && c.sal <= 100 && c.pat >= 0 && c.pat <= 100)) e.push(`Cotisation « ${c.code} » : taux entre 0 et 100 attendus.`); }
  const annees = p.paliersAnciennete.map((x) => x.annees);
  if (p.paliersAnciennete.some((x) => !Number.isInteger(x.annees) || x.annees < 1 || x.annees > 60 || !(x.pourcent >= 0 && x.pourcent <= 50))) e.push("Paliers d'ancienneté : années entières (1 à 60) et pourcentage (0 à 50).");
  if (new Set(annees).size !== annees.length) e.push("Paliers d'ancienneté : deux paliers ont la même ancienneté.");
  return e;
}

// ───────────── Entrées ─────────────
export type PasMode = "personnalise" | "neutre" | "individualise" | "aucun";
export type NatureElement = "gain_soumis" | "gain_non_soumis" | "retenue_brute" | "retenue_nette" | "avantage_nature";
export type ElementRecurrent = { code: string; libelle: string; nature: NatureElement; mode: "montant" | "pourcentage_base"; valeur: number };
export type VariableLigne = { nature: NatureElement; libelle: string; montant: number };

export type VariablesReg = {
  hs25: number; hs50: number; hc10: number; hc25: number;  // heures
  absNonRemJours: number;                                   // jours ouvrés
  maladie: { joursOuvres: number; joursIndemnises: number; joursCarence: number; maintienPct: number | null };
  lignes: VariableLigne[];
};
export const VARIABLES_REG_VIDES: VariablesReg = { hs25: 0, hs50: 0, hc10: 0, hc25: 0, absNonRemJours: 0, maladie: { joursOuvres: 0, joursIndemnises: 0, joursCarence: 0, maintienPct: null }, lignes: [] };

export type SalarieReg = {
  id: number; categorie: Categorie; typeContrat: string;
  salaireBase: number;            // mensuel, temps plein (gratification mensuelle pour un stagiaire)
  tauxTemps: number;
  dateEmbauche: string; dateFinContrat: string | null; dateSortie: string | null;
  mutuelle: "affilie" | "dispense"; prevoyance: boolean;
  pas: { mode: PasMode; taux: number };
  abonnementTransport: number;    // € par mois
  tickets: boolean;
  soldeCp: number; soldeRtt: number;
  heuresHebdoCycle?: number;      // durée hebdomadaire moyenne du cycle horaire (ouvre droit à RTT au-delà de 35 h)
};

export type Cumuls = { brut: number; netImposable: number; netAPayer: number; pas: number; heures: number; exoHs: number; coutEmployeur: number; cotisationsSalariales: number; cotisationsPatronales: number;
  rgduAssiette?: number; rgduSmic?: number; rgduEligible?: number; rgduReduction?: number }; // suivi annuel de la réduction générale (régularisation progressive)
export const CUMULS_VIDES: Cumuls = { brut: 0, netImposable: 0, netAPayer: 0, pas: 0, heures: 0, exoHs: 0, coutEmployeur: 0, cotisationsSalariales: 0, cotisationsPatronales: 0 };

export type EntreeReg = {
  annee: number; mois: number; debut: string; fin: string;
  salarie: SalarieReg; recurrents: ElementRecurrent[]; variables: VariablesReg; cumuls: Cumuls;
};

// ───────────── Sorties ─────────────
export type LigneRemu = { code: string; libelle: string; quantite: number | null; taux: number | null; montant: number; soumis: boolean };
export type LigneCotis = { code: string; libelle: string; risque: string; organisme: string; baseSal: number; baseSalMontant: number; tauxSal: number; montantSal: number; basePat: number; tauxPat: number; montantPat: number; deductible: boolean };
export type LigneNet = { code: string; libelle: string; quantite: number | null; taux: number | null; montant: number; moment: "avant_impot" | "apres_impot" };

export type ResultatReg = {
  annee: number; mois: number;
  remuneration: LigneRemu[]; cotisations: LigneCotis[]; netLignes: LigneNet[];
  totaux: {
    brut: number; assiettePlafonnee: number; plafondEffectif: number;
    cotisationsSalariales: number; cotisationsPatronales: number; reductionRgdu: number; coefficientRgdu: number; deductionHsPatronale: number; reductionHsSalariale: number;
    netAvantImpot: number; netImposable: number; netSocial: number; tauxPas: number; modePas: PasMode; pas: number; retenuesApresImpot: number; netAPayer: number;
    coutEmployeur: number; heures: number; partEmployeurTickets: number; partEmployeurMutuelle: number; ticketsNombre: number; exoHsMois: number;
  };
  cumuls: Cumuls;       // cumuls annuels APRÈS ce bulletin
  compteurs: { soldeCp: number; soldeRtt: number; cpAcquis?: number; rttAcquis?: number };
  alertes: string[];
};

const r2 = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;
const somme = (l: number[]) => r2(l.reduce((s, x) => s + x, 0));

/** Calcule un bulletin complet. */
export function calculerBulletinReg(e: EntreeReg, p: ParamReg): ResultatReg {
  const s = e.salarie, v = e.variables;
  const alertes: string[] = [];
  const joursOuvresMois = compterJoursOuvres(e.debut, e.fin);

  // ── Présence sur le mois (entrée / sortie / fin de contrat en cours de mois)
  const debutPres = s.dateEmbauche > e.debut ? s.dateEmbauche : e.debut;
  const sortie = s.dateSortie ?? s.dateFinContrat;
  const finPres = sortie && sortie < e.fin ? sortie : e.fin;
  const joursPresence = debutPres > finPres ? 0 : compterJoursOuvres(debutPres, finPres);
  const ratioPresence = joursOuvresMois ? Math.min(1, joursPresence / joursOuvresMois) : 0;
  const tauxTemps = s.tauxTemps;
  const baseMois = r2(s.salaireBase * tauxTemps * ratioPresence);
  const tauxHoraire = s.salaireBase / p.heuresLegales; // taux horaire de référence (temps plein)

  // ── Rémunération
  const remu: LigneRemu[] = [];
  const stage = s.categorie === "stagiaire";
  remu.push({ code: "BASE", libelle: stage ? "Gratification de stage" : (ratioPresence < 1 ? "Salaire de base (prorata de présence)" : "Salaire de base"), quantite: r2(p.heuresLegales * tauxTemps * ratioPresence), taux: r2(tauxHoraire), montant: baseMois, soumis: true });

  const jAbs = Math.min(Math.max(v.absNonRemJours, 0), joursPresence);
  if (jAbs > 0 && joursPresence > 0) remu.push({ code: "ABS", libelle: "Absence non rémunérée", quantite: jAbs, taux: null, montant: -r2((baseMois * jAbs) / joursPresence), soumis: true });
  const jMal = Math.min(Math.max(v.maladie.joursOuvres, 0), Math.max(joursPresence - jAbs, 0));
  if (jMal > 0 && joursPresence > 0) remu.push({ code: "ABS_MAL", libelle: "Absence maladie (retenue)", quantite: jMal, taux: null, montant: -r2((baseMois * jMal) / joursPresence), soumis: true });

  if (!stage && s.categorie !== "apprenti") {
    const annees = Math.floor(ancienneteEnMois(s.dateEmbauche, e.fin) / 12);
    const palier = [...p.paliersAnciennete].sort((a, b) => b.annees - a.annees).find((x) => x.annees <= annees);
    if (palier && palier.pourcent > 0) remu.push({ code: "ANC", libelle: `Prime d'ancienneté (${palier.annees} ans et plus)`, quantite: baseMois, taux: palier.pourcent, montant: r2((baseMois * palier.pourcent) / 100), soumis: true });
  }

  // heures supplémentaires et complémentaires
  const hsDef: [string, string, number, number][] = [
    ["HS25", "Heures supplémentaires majorées à 25 %", v.hs25, 25], ["HS50", "Heures supplémentaires majorées à 50 %", v.hs50, 50],
    ["HC10", "Heures complémentaires majorées à 10 %", v.hc10, 10], ["HC25", "Heures complémentaires majorées à 25 %", v.hc25, 25],
  ];
  let montantHs = 0, heuresHs = 0;
  for (const [code, lib, h, maj] of hsDef) {
    if (h > 0) {
      const t = r2(tauxHoraire * (1 + maj / 100)), m = r2(h * tauxHoraire * (1 + maj / 100));
      remu.push({ code, libelle: lib, quantite: h, taux: t, montant: m, soumis: true }); montantHs += m; heuresHs += h;
    }
  }
  montantHs = r2(montantHs);

  // éléments récurrents et variables
  let anValeur = 0, gainsNonSoumis = 0, retenuesNettes = 0;
  const netLignes: LigneNet[] = [];
  const ajouter = (nature: NatureElement, libelle: string, montant: number, code: string, quantite: number | null = null, taux: number | null = null) => {
    if (!(montant > 0)) return;
    if (nature === "gain_soumis") remu.push({ code, libelle, quantite, taux, montant: r2(montant), soumis: true });
    else if (nature === "retenue_brute") remu.push({ code, libelle, quantite, taux, montant: -r2(montant), soumis: true });
    else if (nature === "avantage_nature") { remu.push({ code, libelle: `${libelle} (avantage en nature)`, quantite, taux, montant: r2(montant), soumis: true }); anValeur += r2(montant); }
    else if (nature === "gain_non_soumis") { netLignes.push({ code, libelle, quantite, taux, montant: r2(montant), moment: "avant_impot" }); gainsNonSoumis += r2(montant); }
    else { netLignes.push({ code, libelle, quantite, taux, montant: -r2(montant), moment: "apres_impot" }); retenuesNettes += r2(montant); }
  };
  for (const el of e.recurrents) {
    const m = el.mode === "pourcentage_base" ? (baseMois * el.valeur) / 100 : el.valeur * ratioPresence;
    ajouter(el.nature, el.libelle, m, el.code, null, el.mode === "pourcentage_base" ? el.valeur : null);
  }
  v.lignes.forEach((l, i) => ajouter(l.nature, l.libelle, l.montant, `VAR${i + 1}`));

  // maladie : IJSS subrogées et complément employeur
  let ijss = 0;
  if (v.maladie.joursIndemnises > 0) {
    const smicMensuel = p.smicHoraire * p.heuresLegales;
    const ijMax = r2((0.5 * 1.4 * smicMensuel) / (365 / 12));
    const sjb = s.salaireBase * tauxTemps / (365 / 12);
    const ijJour = Math.min(r2(0.5 * sjb), ijMax);
    ijss = r2(ijJour * v.maladie.joursIndemnises);
    const maintien = v.maladie.maintienPct ?? p.maladie.maintienPct;
    const joursMaintien = v.maladie.joursIndemnises + v.maladie.joursCarence;
    const complement = Math.max(0, r2(((s.salaireBase * tauxTemps) / (365 / 12)) * (maintien / 100) * joursMaintien - ijss));
    if (complement > 0) remu.push({ code: "MAINTIEN", libelle: `Complément employeur maladie (maintien ${maintien} %)`, quantite: joursMaintien, taux: maintien, montant: complement, soumis: true });
  }

  const brut = somme(remu.filter((l) => l.soumis).map((l) => l.montant));
  const heuresBase = p.heuresLegales * tauxTemps * ratioPresence;
  const heuresAbs = joursPresence > 0 ? (heuresBase * (jAbs + jMal)) / joursPresence : 0;
  const heures = r2(heuresBase - heuresAbs + heuresHs);

  // ── Assiettes
  const plafondEff = r2(p.pmss * Math.min(1, tauxTemps) * ratioPresence);
  const smicRef = r2(p.heuresLegales * Math.min(1, tauxTemps) * ratioPresence * p.smicHoraireRgdu);
  const smicMensuel = r2(p.heuresLegales * Math.min(1, tauxTemps) * ratioPresence * p.smicHoraire);
  let assietteSal = brut, assiettePat = brut;
  if (stage) {
    const franchise = r2(p.plafondHoraireSS * (p.stageGratificationPctPlafond / 100) * p.heuresLegales * tauxTemps * ratioPresence);
    assietteSal = assiettePat = Math.max(0, r2(brut - franchise));
  } else if (s.categorie === "apprenti") {
    assietteSal = Math.max(0, r2(brut - (smicMensuel * p.apprentiFranchiseSmicPct) / 100));
  }
  const tranches = (a: number) => {
    const t1 = Math.min(a, plafondEff), t2 = Math.min(Math.max(a - plafondEff, 0), 7 * plafondEff);
    return { totalite: a, t1: r2(t1), t2: r2(t2), t1t2: r2(Math.min(a, 8 * plafondEff)), plafond4: r2(Math.min(a, 4 * plafondEff)) };
  };
  const tSal = tranches(assietteSal), tPat = tranches(assiettePat);

  // mutuelle et prévoyance
  const mutAffilie = s.mutuelle === "affilie" && s.categorie !== "stagiaire";
  const mutTotal = mutAffilie ? r2(p.mutuelle.cotisationMensuelle * ratioPresence) : 0;
  const mutPat = r2((mutTotal * p.mutuelle.partEmployeur) / 100), mutSal = r2(mutTotal - mutPat);

  const cotisations: LigneCotis[] = [];
  const actives = p.cotisations.filter((c) => c.actif && (c.cible === "tous" || s.categorie === "cadre")
    && (c.condition !== "effectif50" || p.effectif50) && (c.condition !== "moins50" || !p.effectif50)
    && (c.condition !== "si_superieur_pmss" || assiettePat > plafondEff)
    && !(c.code.startsWith("PREV") && !s.prevoyance));
  let prevPatronale = 0;
  for (const c of actives) {
    if (c.assiette === "csg") continue;
    const pat = c.code === "AT" ? p.atmp : c.pat;
    const bSal = tSal[c.assiette as keyof typeof tSal], bPat = tPat[c.assiette as keyof typeof tPat];
    const mSal = r2((bSal * c.sal) / 100), mPat = r2((bPat * pat) / 100);
    if (mSal === 0 && mPat === 0) continue;
    cotisations.push({ code: c.code, libelle: c.libelle, risque: c.risque, organisme: c.organisme, baseSal: c.sal > 0 ? bSal : 0, baseSalMontant: bSal, tauxSal: c.sal, montantSal: mSal, basePat: pat > 0 ? bPat : 0, tauxPat: pat, montantPat: mPat, deductible: c.deductible });
    if (c.code.startsWith("PREV")) prevPatronale += mPat;
  }
  prevPatronale = r2(prevPatronale);

  // Mutuelle (ligne dédiée)
  if (mutTotal > 0) cotisations.push({ code: "MUTUELLE", libelle: "Complémentaire santé (mutuelle obligatoire)", risque: "Santé", organisme: "Mutuelle", baseSal: 0, baseSalMontant: 0, tauxSal: 0, montantSal: mutSal, basePat: 0, tauxPat: 0, montantPat: mutPat, deductible: true });

  // Forfait social sur la prévoyance patronale (8 %, entreprises de 11 salariés et plus)
  if (prevPatronale > 0) cotisations.push({ code: "FORFAIT_SOCIAL", libelle: "Forfait social sur la prévoyance (8 %)", risque: "Autres contributions", organisme: "URSSAF", baseSal: 0, baseSalMontant: 0, tauxSal: 0, montantSal: 0, basePat: prevPatronale, tauxPat: 8, montantPat: r2(prevPatronale * 0.08), deductible: false });

  // CSG / CRDS : assiette = brut + contributions patronales de prévoyance et de mutuelle, abattue de 1,75 % jusqu'à 4 plafonds
  const aCsgBrute = Math.max(0, assietteSal + (stage ? 0 : r2(prevPatronale + mutPat)));
  const plafond4 = 4 * plafondEff;
  const baseCsg = r2(Math.min(aCsgBrute, plafond4) * 0.9825 + Math.max(aCsgBrute - plafond4, 0));
  for (const c of p.cotisations.filter((x) => x.assiette === "csg" && x.actif)) {
    cotisations.push({ code: c.code, libelle: c.libelle, risque: c.risque, organisme: c.organisme, baseSal: baseCsg, baseSalMontant: baseCsg, tauxSal: c.sal, montantSal: r2((baseCsg * c.sal) / 100), basePat: 0, tauxPat: 0, montantPat: 0, deductible: c.deductible });
  }

  // réduction de cotisations salariales sur heures supplémentaires et complémentaires
  const cotisVieillesse = cotisations.filter((c) => ["VIEIL_PLAF", "VIEIL_DEPLAF", "ARRCO_T1", "ARRCO_T2", "CEG_T1", "CEG_T2", "CET"].includes(c.code)).reduce((a, c) => a + c.montantSal, 0);
  const reductionHs = montantHs > 0 ? r2(Math.min((montantHs * p.heuresSup.reductionSalariale) / 100, cotisVieillesse)) : 0;
  const deductionHsPat = r2(heuresHs * p.heuresSup.deductionForfaitaire);

  // réduction générale dégressive unique (RGDU)
  // Mode progressif (défaut) : la réduction due depuis le début de l'année est recalculée sur les cumuls (rémunération, SMIC, cotisations),
  // puis diminuée des réductions déjà appliquées. Le mois peut donc porter un complément ou une reprise : c'est la régularisation.
  let reductionRgdu = 0, coefficient = 0;
  const cu = e.cumuls;
  let rgduAssiette = cu.rgduAssiette ?? 0, rgduSmic = cu.rgduSmic ?? 0, rgduEligible = cu.rgduEligible ?? 0;
  if (p.rgdu.actif && s.categorie !== "stagiaire") {
    const progressif = (p.rgdu.regularisation ?? "progressive") === "progressive";
    const smicAvecHs = smicRef + heuresHs * p.smicHoraireRgdu;
    const eligibleMois = cotisations.filter((c) => { const def = p.cotisations.find((x) => x.code === c.code); return def?.rgdu; }).reduce((a, c) => a + (c.code === "AT" ? Math.min(c.montantPat, r2(assiettePat * 0.0049)) : c.montantPat), 0);
    const calc = (assiette: number, smic: number, eligible: number) => {
      if (!(assiette > 0) || !(smic > 0)) return { coef: 0, reduction: 0 };
      const rapport = (3 * smic) / assiette;
      if (rapport <= 1) return { coef: 0, reduction: 0 };
      const coef = Math.min(Math.round((p.rgdu.tmin + p.rgdu.tdelta * Math.pow(0.5 * (rapport - 1), p.rgdu.puissance)) * 10000) / 10000, p.rgdu.tmin + p.rgdu.tdelta);
      return { coef, reduction: r2(Math.min(coef * assiette, eligible)) };
    };
    if (progressif) {
      rgduAssiette = r2(rgduAssiette + assiettePat); rgduSmic = r2(rgduSmic + smicAvecHs); rgduEligible = r2(rgduEligible + eligibleMois);
      const an = calc(rgduAssiette, rgduSmic, rgduEligible);
      coefficient = an.coef;
      reductionRgdu = r2(an.reduction - (cu.rgduReduction ?? 0));
    } else {
      const m = calc(assiettePat, smicAvecHs, eligibleMois);
      coefficient = m.coef; reductionRgdu = m.reduction;
    }
  }
  if (reductionRgdu < 0) alertes.push(`Régularisation de la réduction générale : ${r2(-reductionRgdu).toFixed(2).replace(".", ",")} € repris ce mois (la rémunération cumulée depuis janvier a augmenté par rapport au SMIC).`);

  const cotisSal = r2(cotisations.reduce((a, c) => a + c.montantSal, 0) - reductionHs);
  const cotisPatBrutes = r2(cotisations.reduce((a, c) => a + c.montantPat, 0));
  const cotisPat = r2(cotisPatBrutes - reductionRgdu - deductionHsPat);

  // ── Indemnités journalières (subrogation) : soumises à CSG/CRDS
  const ijssCsg = ijss > 0 ? r2(ijss * 0.062) : 0, ijssCrds = ijss > 0 ? r2(ijss * 0.005) : 0;
  if (ijss > 0) {
    netLignes.push({ code: "IJSS", libelle: "Indemnités journalières de Sécurité sociale (subrogation)", quantite: v.maladie.joursIndemnises, taux: null, montant: ijss, moment: "avant_impot" });
    netLignes.push({ code: "IJSS_CSG", libelle: "CSG sur indemnités journalières (6,2 %)", quantite: null, taux: 6.2, montant: -ijssCsg, moment: "avant_impot" });
    netLignes.push({ code: "IJSS_CRDS", libelle: "CRDS sur indemnités journalières (0,5 %)", quantite: null, taux: 0.5, montant: -ijssCrds, moment: "avant_impot" });
  }

  // ── Frais de transport et titres-restaurant
  if (s.abonnementTransport > 0) {
    const m = r2((s.abonnementTransport * p.transportPct) / 100);
    netLignes.push({ code: "TRANSPORT", libelle: `Remboursement abonnement transports publics (${p.transportPct} %)`, quantite: null, taux: p.transportPct, montant: m, moment: "avant_impot" }); gainsNonSoumis += m;
  }
  const joursTravailles = Math.max(joursPresence - jAbs - jMal - Math.min(v.maladie.joursIndemnises, joursPresence), 0);
  const ticketsNombre = s.tickets && !stage ? joursTravailles : 0;
  const partSalTicket = r2(ticketsNombre * p.ticket.valeur * (1 - p.ticket.partEmployeur / 100));
  const partEmpTicket = r2(ticketsNombre * p.ticket.valeur * (p.ticket.partEmployeur / 100));
  if (ticketsNombre > 0 && partSalTicket > 0) netLignes.push({ code: "TICKETS", libelle: "Titres-restaurant (part salariale)", quantite: ticketsNombre, taux: r2(p.ticket.valeur * (1 - p.ticket.partEmployeur / 100)), montant: -partSalTicket, moment: "avant_impot" });
  if (ticketsNombre > 0 && p.ticket.valeur * (p.ticket.partEmployeur / 100) > p.ticket.plafondExoneration) alertes.push("La part employeur des titres-restaurant dépasse le plafond d'exonération : l'excédent devrait être soumis à cotisations.");

  // ── Net
  const gainsNet = r2(netLignes.filter((l) => l.moment === "avant_impot").reduce((a, l) => a + l.montant, 0));
  const netAvantImpot = r2(brut - cotisSal - anValeur + gainsNet);

  // Net imposable : brut + contributions patronales de prévoyance et mutuelle − cotisations déductibles − CSG déductible − exonération HS
  const cotisDeductibles = r2(cotisations.filter((c) => c.deductible).reduce((a, c) => a + c.montantSal, 0) - reductionHs);
  const exoHsMois = montantHs > 0 ? r2(Math.min(montantHs, Math.max(0, p.heuresSup.plafondExoFiscale - e.cumuls.exoHs))) : 0;
  const netImposable = Math.max(0, r2(brut + r2(prevPatronale + mutPat) + (ijss - r2(ijss * 0.038)) - cotisDeductibles - exoHsMois));
  const netSocial = Math.max(0, r2(brut - cotisDeductibles + (ijss - r2(ijss * 0.038))));

  // ── Prélèvement à la source
  let tauxPas = 0;
  if (s.pas.mode === "neutre") tauxPas = tauxNeutre(netImposable);
  else if (s.pas.mode === "personnalise" || s.pas.mode === "individualise") tauxPas = s.pas.taux;
  const pas = s.pas.mode === "aucun" ? 0 : r2((netImposable * tauxPas) / 100);
  if (s.pas.mode === "neutre") alertes.push("Aucun taux personnalisé : le taux neutre de la grille a été appliqué.");

  const netAPayer = r2(netAvantImpot - pas - retenuesNettes);
  if (netAPayer < 0) alertes.push("Net à payer négatif : vérifier les retenues (acomptes, saisies, avances).");
  if (!stage && s.categorie !== "apprenti" && tauxTemps > 0 && ratioPresence >= 1 && s.salaireBase * tauxTemps < smicMensuel - 0.01) alertes.push("Le salaire de base est inférieur au SMIC proratisé au temps de travail.");

  const coutEmployeur = r2(brut + cotisPat + partEmpTicket + gainsNonSoumis);

  // ── Acquisition des congés du mois (créditée au solde à la validation de la paie)
  // Congés payés : 2,08 jours ouvrés par mois complet, au prorata de la présence ; l'absence non rémunérée n'en ouvre pas,
  // l'arrêt maladie non professionnel en ouvre à hauteur de 80 % (2 jours ouvrables par mois au lieu de 2,5).
  // RTT : heures du cycle au-delà de 35 h, converties en jours ; seuls les jours réellement travaillés en ouvrent.
  const cg = p.conges ?? { acquisitionAuto: true, cpJoursParMois: 2.08 };
  let cpAcquis = 0, rttAcquis = 0;
  if (cg.acquisitionAuto && !stage && joursOuvresMois > 0) {
    cpAcquis = r2((cg.cpJoursParMois * (joursPresence - jAbs - jMal + 0.8 * jMal)) / joursOuvresMois);
    const h = s.heuresHebdoCycle ?? 0;
    if (h > 35 && tauxTemps >= 1) rttAcquis = r2((((h - 35) * 52) / 12 / (h / 5)) * ((joursPresence - jAbs - jMal) / joursOuvresMois));
  }

  const c = e.cumuls;
  const cumuls: Cumuls = {
    brut: r2(c.brut + brut), netImposable: r2(c.netImposable + netImposable), netAPayer: r2(c.netAPayer + netAPayer), pas: r2(c.pas + pas), heures: r2(c.heures + heures),
    exoHs: r2(c.exoHs + exoHsMois), coutEmployeur: r2(c.coutEmployeur + coutEmployeur), cotisationsSalariales: r2(c.cotisationsSalariales + cotisSal), cotisationsPatronales: r2(c.cotisationsPatronales + cotisPat),
    rgduAssiette, rgduSmic, rgduEligible, rgduReduction: r2((c.rgduReduction ?? 0) + reductionRgdu),
  };

  return {
    annee: e.annee, mois: e.mois, remuneration: remu, cotisations, netLignes,
    totaux: {
      brut, assiettePlafonnee: tPat.t1, plafondEffectif: plafondEff, cotisationsSalariales: cotisSal, cotisationsPatronales: cotisPat, reductionRgdu, coefficientRgdu: coefficient, deductionHsPatronale: deductionHsPat, reductionHsSalariale: reductionHs,
      netAvantImpot, netImposable, netSocial, tauxPas, modePas: s.pas.mode, pas, retenuesApresImpot: r2(retenuesNettes), netAPayer, coutEmployeur, heures,
      partEmployeurTickets: partEmpTicket, partEmployeurMutuelle: mutPat, ticketsNombre, exoHsMois,
    },
    cumuls, compteurs: { soldeCp: s.soldeCp, soldeRtt: s.soldeRtt, cpAcquis, rttAcquis }, alertes,
  };
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { calculerBulletinReg, categorieDe, CUMULS_VIDES, PARAM_REG_DEFAUT, tauxNeutre, VARIABLES_REG_VIDES, verifierParamReg, type EntreeReg, type SalarieReg } from "../src/lib/paie-reglementaire";

const sal = (o: Partial<SalarieReg> = {}): SalarieReg => ({
  id: 1, categorie: "non_cadre", typeContrat: "CDI", salaireBase: 2500, tauxTemps: 1, dateEmbauche: "2025-06-01", dateFinContrat: null, dateSortie: null,
  mutuelle: "affilie", prevoyance: true, pas: { mode: "personnalise", taux: 10 }, abonnementTransport: 0, tickets: false, soldeCp: 10, soldeRtt: 2, ...o,
});
const ent = (s: Partial<SalarieReg> = {}, v: Partial<typeof VARIABLES_REG_VIDES> = {}, cumuls = CUMULS_VIDES): EntreeReg => ({
  annee: 2026, mois: 3, debut: "2026-03-01", fin: "2026-03-31", salarie: sal(s), recurrents: [], variables: { ...VARIABLES_REG_VIDES, ...v }, cumuls,
});
const ligne = (r: ReturnType<typeof calculerBulletinReg>, code: string) => r.cotisations.find((c) => c.code === code);

test("non-cadre à 2 500 € : cotisations ligne par ligne, CSG, net imposable, PAS, net à payer", () => {
  const r = calculerBulletinReg(ent(), PARAM_REG_DEFAUT);
  assert.equal(r.totaux.brut, 2500);
  assert.equal(ligne(r, "VIEIL_PLAF")!.montantSal, 172.5); assert.equal(ligne(r, "VIEIL_PLAF")!.montantPat, 213.75);
  assert.equal(ligne(r, "VIEIL_DEPLAF")!.montantSal, 10); assert.equal(ligne(r, "VIEIL_DEPLAF")!.montantPat, 52.75);
  assert.equal(ligne(r, "MALADIE")!.montantPat, 325); assert.equal(ligne(r, "AF")!.montantPat, 131.25);
  assert.equal(ligne(r, "ARRCO_T1")!.montantSal, 78.75); assert.equal(ligne(r, "ARRCO_T1")!.montantPat, 118);
  assert.equal(ligne(r, "CEG_T1")!.montantSal, 21.5); assert.equal(ligne(r, "CEG_T1")!.montantPat, 32.25);
  assert.equal(ligne(r, "CHOMAGE")!.montantPat, 101.25); assert.equal(ligne(r, "AT")!.montantPat, 30);
  assert.equal(ligne(r, "CET"), undefined, "la CET n'est due qu'au-dessus du plafond");
  assert.equal(ligne(r, "MUTUELLE")!.montantSal, 25); assert.equal(ligne(r, "MUTUELLE")!.montantPat, 25);
  assert.equal(ligne(r, "PREV_COMP")!.montantSal, 8.75); assert.equal(ligne(r, "PREV_COMP")!.montantPat, 11.25);
  assert.equal(ligne(r, "FORFAIT_SOCIAL")!.montantPat, 0.9);
  // CSG/CRDS : (2 500 + 11,25 + 25) × 98,25 %
  assert.equal(ligne(r, "CSG_DED")!.baseSal, 2491.87);
  assert.equal(ligne(r, "CSG_DED")!.montantSal, 169.45); assert.equal(ligne(r, "CSG_NONDED")!.montantSal, 59.8); assert.equal(ligne(r, "CRDS")!.montantSal, 12.46);
  assert.equal(r.totaux.cotisationsSalariales, 558.21);
  assert.equal(r.totaux.netAvantImpot, 1941.79);
  assert.equal(r.totaux.netImposable, 2050.3);
  assert.equal(r.totaux.pas, 205.03);
  assert.equal(r.totaux.netAPayer, 1736.76);
  assert.equal(r.totaux.coutEmployeur, r2(2500 + r.totaux.cotisationsPatronales));
});
const r2 = (x: number) => Math.round(x * 100) / 100;

test("réduction générale dégressive : coefficient 2026 et plafond à 3 SMIC", () => {
  const r = calculerBulletinReg(ent(), PARAM_REG_DEFAUT);
  assert.ok(Math.abs(r.totaux.coefficientRgdu - 0.1735) < 0.0006, String(r.totaux.coefficientRgdu));
  assert.ok(r.totaux.reductionRgdu > 400 && r.totaux.reductionRgdu < 440);
  const somme = r.cotisations.reduce((a, c) => a + c.montantPat, 0);
  assert.equal(r.totaux.cotisationsPatronales, r2(somme - r.totaux.reductionRgdu));
  const haut = calculerBulletinReg(ent({ salaireBase: 6000 }), PARAM_REG_DEFAUT);
  assert.equal(haut.totaux.reductionRgdu, 0);
  const smic = calculerBulletinReg(ent({ salaireBase: 1823.07 }), PARAM_REG_DEFAUT);
  assert.ok(smic.totaux.coefficientRgdu > 0.39 && smic.totaux.coefficientRgdu <= 0.4021);
  const sans = calculerBulletinReg(ent(), { ...PARAM_REG_DEFAUT, rgdu: { ...PARAM_REG_DEFAUT.rgdu, actif: false } });
  assert.equal(sans.totaux.reductionRgdu, 0);
});

test("cadre au-dessus du plafond : tranche 2, CET, APEC, prévoyance cadres", () => {
  const r = calculerBulletinReg(ent({ categorie: "cadre", salaireBase: 6000 }), PARAM_REG_DEFAUT);
  assert.equal(ligne(r, "VIEIL_PLAF")!.baseSalMontant, 4005);
  assert.equal(ligne(r, "ARRCO_T2")!.baseSalMontant, 1995); assert.equal(ligne(r, "ARRCO_T2")!.montantSal, 172.37);
  assert.equal(ligne(r, "CET")!.baseSalMontant, 6000); assert.equal(ligne(r, "CET")!.montantSal, 8.4);
  assert.equal(ligne(r, "APEC")!.montantSal, 1.44);
  assert.equal(ligne(r, "PREV_CADRE")!.montantPat, 60.08);
  const non = calculerBulletinReg(ent({ salaireBase: 6000 }), PARAM_REG_DEFAUT);
  assert.equal(ligne(non, "APEC"), undefined); assert.equal(ligne(non, "PREV_CADRE"), undefined);
});

test("temps partiel : plafond proratisé au temps de travail", () => {
  const r = calculerBulletinReg(ent({ salaireBase: 5000, tauxTemps: 0.5 }), PARAM_REG_DEFAUT);
  assert.equal(r.totaux.brut, 2500);
  assert.equal(r.totaux.plafondEffectif, 2002.5);
  assert.equal(ligne(r, "VIEIL_PLAF")!.baseSalMontant, 2002.5);
  assert.equal(ligne(r, "ARRCO_T2")!.baseSalMontant, 497.5);
});

test("heures supplémentaires : majoration, réduction salariale, exonération fiscale plafonnée, déduction forfaitaire", () => {
  const r = calculerBulletinReg(ent({}, { hs25: 8 }), PARAM_REG_DEFAUT);
  const hs = r.remuneration.find((l) => l.code === "HS25")!;
  assert.equal(hs.montant, r2(8 * (2500 / 151.67) * 1.25));
  assert.equal(r.totaux.reductionHsSalariale, r2(hs.montant * 0.1131));
  assert.equal(r.totaux.exoHsMois, hs.montant);
  assert.equal(r.totaux.deductionHsPatronale, 4);
  const plafonne = calculerBulletinReg(ent({}, { hs25: 8 }, { ...CUMULS_VIDES, exoHs: 7450 }), PARAM_REG_DEFAUT);
  assert.equal(plafonne.totaux.exoHsMois, 50);
  const sans = calculerBulletinReg(ent(), PARAM_REG_DEFAUT);
  assert.ok(r.totaux.netAvantImpot > sans.totaux.netAvantImpot + hs.montant * 0.7);
});

test("absence non rémunérée, maladie avec subrogation et complément employeur", () => {
  const abs = calculerBulletinReg(ent({}, { absNonRemJours: 2 }), PARAM_REG_DEFAUT);
  assert.equal(abs.remuneration.find((l) => l.code === "ABS")!.montant, -r2((2500 * 2) / 22));
  const mal = calculerBulletinReg(ent({}, { maladie: { joursOuvres: 5, joursIndemnises: 7, joursCarence: 3, maintienPct: null } }), PARAM_REG_DEFAUT);
  const ij = mal.netLignes.find((l) => l.code === "IJSS")!;
  assert.equal(ij.montant, 287.7);
  assert.ok(mal.netLignes.find((l) => l.code === "IJSS_CSG")!.montant < 0);
  assert.ok(mal.remuneration.some((l) => l.code === "MAINTIEN"));
  assert.ok(mal.totaux.brut < 2500 + 150);
});

test("entrée en cours de mois : prorata de présence sur le salaire et le plafond", () => {
  const r = calculerBulletinReg(ent({ dateEmbauche: "2026-03-16" }), PARAM_REG_DEFAUT);
  assert.equal(r.totaux.brut, r2((2500 * 12) / 22));
  assert.equal(r.totaux.plafondEffectif, r2((4005 * 12) / 22));
});

test("alternant et stagiaire : franchises d'assiette", () => {
  const alt = calculerBulletinReg(ent({ categorie: "apprenti", typeContrat: "Alternance", salaireBase: 1100, mutuelle: "dispense", pas: { mode: "aucun", taux: 0 } }), PARAM_REG_DEFAUT);
  assert.equal(alt.totaux.brut, 1100);
  assert.ok(ligne(alt, "VIEIL_PLAF")!.baseSalMontant < 200, "cotisations salariales sur la seule part au-delà de 50 % du SMIC");
  assert.equal(ligne(alt, "VIEIL_PLAF")!.basePat, 1100);
  const st = calculerBulletinReg(ent({ categorie: "stagiaire", typeContrat: "Stage", salaireBase: 600, mutuelle: "dispense", pas: { mode: "aucun", taux: 0 } }), PARAM_REG_DEFAUT);
  assert.equal(st.totaux.cotisationsSalariales, 0); assert.equal(st.totaux.cotisationsPatronales, 0);
  assert.equal(st.totaux.netAPayer, 600);
});

test("éléments non soumis, avantages en nature, titres-restaurant, transport, retenues après impôt", () => {
  const e = ent({ tickets: true, abonnementTransport: 90 }, { lignes: [
    { nature: "avantage_nature", libelle: "Véhicule", montant: 150 },
    { nature: "gain_non_soumis", libelle: "Indemnité de déplacement", montant: 40 },
    { nature: "retenue_nette", libelle: "Acompte", montant: 300 },
    { nature: "gain_soumis", libelle: "Prime de performance", montant: 200 },
  ] });
  const r = calculerBulletinReg(e, PARAM_REG_DEFAUT);
  assert.equal(r.totaux.brut, 2500 + 150 + 200);
  assert.equal(r.totaux.ticketsNombre, 22);
  assert.equal(r.netLignes.find((l) => l.code === "TICKETS")!.montant, -r2(22 * 9 * 0.4));
  assert.equal(r.netLignes.find((l) => l.code === "TRANSPORT")!.montant, 45);
  assert.equal(r.totaux.retenuesApresImpot, 300);
  assert.equal(r.totaux.netAPayer, r2(r.totaux.netAvantImpot - r.totaux.pas - 300));
  const sans = calculerBulletinReg(ent({ tickets: true, abonnementTransport: 90 }), PARAM_REG_DEFAUT);
  assert.ok(r.totaux.partEmployeurTickets === sans.totaux.partEmployeurTickets);
});

test("prélèvement à la source : taux neutre, personnalisé, aucun ; cumuls", () => {
  assert.equal(tauxNeutre(1634.99), 0); assert.equal(tauxNeutre(1635), 0.5); assert.equal(tauxNeutre(2500), 5.3); assert.equal(tauxNeutre(60000), 43);
  const n = calculerBulletinReg(ent({ pas: { mode: "neutre", taux: 0 } }), PARAM_REG_DEFAUT);
  assert.equal(n.totaux.tauxPas, 2.9); assert.ok(n.alertes.some((a) => /taux neutre/.test(a)));
  const a = calculerBulletinReg(ent({ pas: { mode: "aucun", taux: 0 } }), PARAM_REG_DEFAUT);
  assert.equal(a.totaux.pas, 0);
  const c = calculerBulletinReg(ent({}, {}, { ...CUMULS_VIDES, brut: 5000, netImposable: 4000, pas: 400 }), PARAM_REG_DEFAUT);
  assert.equal(c.cumuls.brut, 7500); assert.equal(c.cumuls.pas, r2(400 + c.totaux.pas)); assert.equal(c.cumuls.netImposable, r2(4000 + c.totaux.netImposable));
});

test("catégorie, paramètres et alertes", () => {
  assert.equal(categorieDe("CDI", "Cadre confirmé"), "cadre"); assert.equal(categorieDe("CDI", "TAM N2"), "non_cadre");
  assert.equal(categorieDe("Alternance", "Employé N1"), "apprenti"); assert.equal(categorieDe("Stage", "Cadre"), "stagiaire");
  assert.deepEqual(verifierParamReg(PARAM_REG_DEFAUT), []);
  assert.ok(verifierParamReg({ ...PARAM_REG_DEFAUT, mutuelle: { cotisationMensuelle: 50, partEmployeur: 30 } }).some((x) => /50 %/.test(x)));
  assert.ok(verifierParamReg({ ...PARAM_REG_DEFAUT, transportPct: 20 }).length > 0);
  const neg = calculerBulletinReg(ent({}, { lignes: [{ nature: "retenue_nette", libelle: "Saisie", montant: 5000 }] }), PARAM_REG_DEFAUT);
  assert.ok(neg.totaux.netAPayer < 0 && neg.alertes.some((a) => /négatif/.test(a)));
  const bas = calculerBulletinReg(ent({ salaireBase: 1500 }), PARAM_REG_DEFAUT);
  assert.ok(bas.alertes.some((a) => /SMIC/.test(a)));
});

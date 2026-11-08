import { test } from "node:test";
import assert from "node:assert/strict";
import { calculerBulletin, verifierParametres, PARAM_PAIE_DEFAUT, VARIABLES_VIDES, dernierJour, libelleMois, type EntreePaie, type ParamPaie } from "../src/lib/paie";

const P: ParamPaie = { ...PARAM_PAIE_DEFAUT };
const base = (o: Partial<EntreePaie> = {}): EntreePaie => ({
  salaireBrutMensuel: 3000, tauxTemps: 1, dateEmbauche: "2025-06-01", finPeriode: "2026-10-31", joursOuvresMois: 22, variables: { ...VARIABLES_VIDES }, ...o,
});

test("cas simple : brut, cotisations, net et coût employeur (formules du CDC)", () => {
  const r = calculerBulletin(base(), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(r.brutTotal, 3000);
  assert.equal(r.cotisationsSalariales, 660);      // 22 %
  assert.equal(r.mutuelle, 25);
  assert.equal(r.netAPayer, 2315);                 // 3000 − 660 − 25
  assert.equal(r.cotisationsPatronales, 1260);     // 42 %
  assert.equal(r.coutEmployeur, 4260);             // brut + patronales
});
test("temps partiel : le brut de base suit le taux de temps de travail", () => {
  const r = calculerBulletin(base({ tauxTemps: 0.8 }), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(r.brutTotal, 2400);
  assert.equal(r.lignes[0].taux, 80);
});
test("prime d'ancienneté : palier le plus élevé atteint", () => {
  const prime = (embauche: string) => calculerBulletin(base({ dateEmbauche: embauche }), { ...P, transport: 0 }).lignes.find((l) => l.code === "ANC");
  assert.equal(prime("2025-06-01"), undefined, "1 an : aucun palier");
  assert.equal(prime("2023-10-31")?.montant, 30, "3 ans pile : 1 % de 3000");
  assert.equal(prime("2023-11-01"), undefined, "2 ans 11 mois : pas encore");
  assert.equal(prime("2020-01-01")?.montant, 60, "6 ans : palier 5 ans, 2 %");
  assert.equal(prime("2005-01-01")?.montant, 120, "21 ans : palier 15 ans, 4 %");
});
test("heures supplémentaires : taux horaire majoré", () => {
  const r = calculerBulletin(base({ variables: { ...VARIABLES_VIDES, hsNombre: 10, hsMajoration: 25 } }), { ...P, transport: 0, paliersAnciennete: [] });
  const hs = r.lignes.find((l) => l.code === "HS")!;
  assert.equal(hs.montant, 247.25);                 // 3000 / 151,67 × 1,25 × 10 = 247,25
  assert.equal(r.brutTotal, 3247.25);
});
test("prime ponctuelle et libellé par défaut", () => {
  const r = calculerBulletin(base({ variables: { ...VARIABLES_VIDES, primeMontant: 500, primeLibelle: "Prime objectifs" } }), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(r.lignes.find((l) => l.code === "PRI")?.libelle, "Prime objectifs");
  assert.equal(r.brutTotal, 3500);
  const r2 = calculerBulletin(base({ variables: { ...VARIABLES_VIDES, primeMontant: 100 } }), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(r2.lignes.find((l) => l.code === "PRI")?.libelle, "Prime exceptionnelle");
});
test("absence non rémunérée : déduction au prorata des jours ouvrés du mois", () => {
  const r = calculerBulletin(base({ variables: { ...VARIABLES_VIDES, absNonRemJours: 2 }, joursOuvresMois: 20 }), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(r.lignes.find((l) => l.code === "ABS")?.montant, -300);   // 3000 × 2 / 20
  assert.equal(r.brutTotal, 2700);
  assert.equal(r.tickets.nombre, 18, "pas de ticket les jours d'absence");
  const tout = calculerBulletin(base({ variables: { ...VARIABLES_VIDES, absNonRemJours: 99 }, joursOuvresMois: 20 }), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(tout.brutTotal, 0, "plafonné au nombre de jours ouvrés du mois");
});
test("tickets restaurant : informatifs, hors net (le net suit la formule du CDC)", () => {
  const r = calculerBulletin(base({ joursOuvresMois: 20 }), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(r.tickets.partEmployeur, 108);       // 20 × 9 × 60 %
  assert.equal(r.netAPayer, 2315);
  assert.equal(r.lignes.find((l) => l.code === "TR")?.sens, "info");
});
test("arrondis au centime, sans dérive flottante", () => {
  const r = calculerBulletin(base({ salaireBrutMensuel: 2452.42, tauxTemps: 0.8 }), { ...P, transport: 0, paliersAnciennete: [] });
  assert.equal(r.brutTotal, 1961.94);               // 1961,936 arrondi
  assert.equal(r.cotisationsSalariales, 431.63);    // 22 % de 1961,94
  assert.equal(r.netAPayer, Math.round((1961.94 - 431.63 - 25) * 100) / 100);
  // cohérence : la somme des lignes de gain donne le brut
  const g = r.lignes.filter((l) => l.sens !== "info" && l.code !== "COTS" && l.code !== "MUT").reduce((s, l) => s + Math.round(l.montant * 100), 0);
  assert.equal(g, 196194);
});
test("paramètres : validation", () => {
  assert.deepEqual(verifierParametres(P), []);
  assert.ok(verifierParametres({ ...P, tauxSalarial: 120 }).length > 0);
  assert.ok(verifierParametres({ ...P, mutuelleSalariale: -1 }).length > 0);
  assert.ok(verifierParametres({ ...P, paliersAnciennete: [{ annees: 5, pourcent: 1 }, { annees: 5, pourcent: 2 }] }).length > 0);
  assert.ok(verifierParametres({ ...P, tauxPatronal: NaN }).length > 0);
});
test("dates de période", () => {
  assert.equal(dernierJour(2026, 2), "2026-02-28"); assert.equal(dernierJour(2028, 2), "2028-02-29"); assert.equal(dernierJour(2026, 11), "2026-11-30");
  assert.equal(libelleMois(2026, 8), "août 2026");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { appliquerRetenues, calculerSolde, indemniteLegaleLicenciement, quotiteSaisissable, verifierRetenue, FRACTION_INSAISISSABLE_2026 } from "../src/lib/paie-solde";

test("quotité saisissable : barème 2026 cumulatif et fraction insaisissable", () => {
  assert.equal(quotiteSaisissable(0), 0);
  assert.equal(quotiteSaisissable(500), 0); // le salarié doit garder 651,69 €
  assert.equal(quotiteSaisissable(1000), 108.58); // 18,67 + 35,42 + 54,50 (1/5 de 272,5) = 108,58
  assert.equal(quotiteSaisissable(2000), 469.49); // somme des tranches 1/20, 1/10, 1/5, 1/4, 1/3 puis 2/3
  assert.ok(2000 - quotiteSaisissable(2000) >= FRACTION_INSAISISSABLE_2026);
  assert.ok(quotiteSaisissable(10000) > 8000, "au-delà de 2 150,83 € la tranche est saisissable en totalité");
});

test("retenues : priorités, plafonds et jamais de net négatif", () => {
  const l = appliquerRetenues([
    { id: 1, type: "acompte", libelle: "Acompte", mensualite: null, reste: 300 },
    { id: 2, type: "saisie", libelle: "Saisie", mensualite: 5000, reste: 5000 },
    { id: 3, type: "pension", libelle: "Pension", mensualite: 200, reste: 2400 },
  ], 1800);
  assert.equal(l[0].type, "pension"); assert.equal(l[0].montant, 200);
  assert.equal(l[1].type, "saisie"); assert.ok(l[1].plafonnee); assert.ok(l[1].montant <= quotiteSaisissable(1800));
  const total = l.reduce((s, x) => s + x.montant, 0);
  assert.ok(total <= 1800);
  assert.deepEqual(appliquerRetenues([{ id: 1, type: "acompte", libelle: "A", mensualite: null, reste: 100 }], 0), []);
  const m = appliquerRetenues([{ id: 1, type: "avance", libelle: "Avance", mensualite: 100, reste: 60 }], 1500);
  assert.equal(m[0].montant, 60); assert.equal(m[0].plafonnee, false);
});

test("retenue : validations", () => {
  assert.match(verifierRetenue({ type: "x", libelle: "a", montantTotal: 10, mensualite: null, dateDebut: "2026-01-01" })!, /Type/);
  assert.match(verifierRetenue({ type: "avance", libelle: "", montantTotal: 10, mensualite: null, dateDebut: "2026-01-01" })!, /libellé/);
  assert.match(verifierRetenue({ type: "avance", libelle: "a", montantTotal: 10, mensualite: 50, dateDebut: "2026-01-01" })!, /mensualité/);
  assert.equal(verifierRetenue({ type: "avance", libelle: "a", montantTotal: 100, mensualite: 50, dateDebut: "2026-01-01" }), null);
});

test("solde : licenciement avec préavis non effectué, congés et indemnité légale", () => {
  const r = calculerSolde({ motif: "Licenciement", typeContrat: "CDI", dateEmbauche: "2016-01-01", dateSortie: "2026-01-01", salaireMensuel: 3000, soldeCp: 10, soldeRtt: 2, payerRtt: false, preavisMois: 2, preavisEffectue: false, cdiProposeFinCdd: false });
  const c = (k: string) => r.lignes.find((x) => x.code === k)!;
  assert.equal(c("ICCP").montant, Math.round(10 * 3000 / 21.67 * 100) / 100);
  assert.equal(c("PREAVIS").montant, 6000); assert.equal(c("CP_PREAVIS").montant, 600);
  assert.ok(Math.abs(c("INDEM_LEG").montant - 3000 * 10.0027 / 4) < 5, `indemnité ${c("INDEM_LEG").montant}`);
  assert.ok(!r.lignes.some((x) => x.code === "RTT"));
  assert.equal(r.total, Math.round(r.lignes.reduce((s, x) => s + x.montant, 0) * 100) / 100);
});

test("solde : ancienneté courte, démission, fin de CDD, retraite", () => {
  assert.equal(indemniteLegaleLicenciement(0.5, 3000), 0);
  assert.equal(indemniteLegaleLicenciement(12, 3000), Math.round(3000 * (10 / 4 + 2 / 3) * 100) / 100);
  const dem = calculerSolde({ motif: "Démission", typeContrat: "CDI", dateEmbauche: "2020-01-01", dateSortie: "2026-03-31", salaireMensuel: 2500, soldeCp: 5, soldeRtt: 0, payerRtt: false, preavisMois: 1, preavisEffectue: true, cdiProposeFinCdd: false });
  assert.deepEqual(dem.lignes.map((x) => x.code), ["ICCP"]);
  const cdd = calculerSolde({ motif: "Fin de CDD", typeContrat: "CDD", dateEmbauche: "2025-09-01", dateSortie: "2026-02-28", salaireMensuel: 2000, soldeCp: 0, soldeRtt: 0, payerRtt: false, preavisMois: 0, preavisEffectue: true, cdiProposeFinCdd: false });
  const prec = cdd.lignes.find((x) => x.code === "PRECARITE")!;
  assert.ok(prec.montant > 1150 && prec.montant < 1230, `précarité ${prec.montant}`);
  const sans = calculerSolde({ motif: "Fin de CDD", typeContrat: "CDD", dateEmbauche: "2025-09-01", dateSortie: "2026-02-28", salaireMensuel: 2000, soldeCp: 0, soldeRtt: 0, payerRtt: false, preavisMois: 0, preavisEffectue: true, cdiProposeFinCdd: true });
  assert.equal(sans.lignes.length, 0);
  const ret = calculerSolde({ motif: "Retraite", typeContrat: "CDI", dateEmbauche: "2000-01-01", dateSortie: "2026-06-30", salaireMensuel: 4000, soldeCp: 0, soldeRtt: 0, payerRtt: false, preavisMois: 0, preavisEffectue: true, cdiProposeFinCdd: false });
  assert.equal(ret.lignes[0].montant, 6000);
});

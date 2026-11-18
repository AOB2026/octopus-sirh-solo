import { test } from "node:test";
import assert from "node:assert/strict";
import { calculerJournee, calculerSemaine, minutesNuit, reglesGta, REGLES_GTA_DEMO, type EntreeJournee, type BadgeageEntree } from "../src/lib/gta-temps";
import type { Regle } from "../src/lib/regles-paie";

const R = reglesGta([], "2026-11-16", "Employé N2");
const P = { debut: "09:00", fin: "17:30", pause: 30, source: "cycle" as const };
let n = 0;
const B = (...l: [string, "E" | "S"][]): BadgeageEntree[] => l.map(([heure, sens]) => ({ id: ++n, heure, sens, origine: "badgeuse" }));
const J = (o: Partial<EntreeJournee>) => calculerJournee({ date: "2026-11-16", aujourdhui: "2026-11-18", plage: P, badgeages: [], absences: [], ferie: false, derniereSortieVeille: null, regles: R, ...o });
const codes = (r: ReturnType<typeof calculerJournee>) => r.anomalies.map((a) => a.code);

test("journée complète : présence, pause, temps validé, aucune anomalie", () => {
  const r = J({ badgeages: B(["08:58", "E"], ["12:30", "S"], ["13:00", "E"], ["17:31", "S"]) });
  assert.equal(r.theorique, 480); assert.equal(r.presence, 513); assert.equal(r.pauses, 30);
  assert.equal(r.ecrete, 3); assert.equal(r.effectif, 480); assert.equal(r.valide, 480); assert.equal(r.paye, 480);
  assert.deepEqual(codes(r), []);
  assert.equal(r.etapes.length, 7); assert.match(r.etapes[1].lignes.join(" "), /L3131-1/);
});

test("retard, départ anticipé (au-delà des tolérances) et arrondi", () => {
  const r = J({ badgeages: B(["09:20", "E"], ["12:30", "S"], ["13:00", "E"], ["17:00", "S"]) });
  assert.equal(r.retard, 20); assert.equal(r.departAnticipe, 30);
  assert.ok(codes(r).includes("RETARD") && codes(r).includes("DEPART_ANTICIPE"));
  assert.equal(r.valide, 430);
  const t = J({ badgeages: B(["09:04", "E"], ["12:30", "S"], ["13:00", "E"], ["17:30", "S"]) });
  assert.equal(t.retard, 0); assert.equal(t.valide, 475); // 476 min arrondies au pas de 5
});

test("badgeages incomplets ou doublés", () => {
  assert.ok(codes(J({ badgeages: B(["09:00", "E"]) })).includes("SORTIE_MANQUANTE"));
  assert.equal(J({ badgeages: B(["09:00", "E"]) }).anomalies[0].niveau, "bloquante");
  assert.ok(codes(J({ badgeages: B(["17:30", "S"]) })).includes("SORTIE_SANS_ENTREE"));
  const d = J({ badgeages: B(["09:00", "E"], ["09:00", "E"], ["10:00", "E"], ["17:30", "S"]) });
  assert.ok(codes(d).includes("DOUBLE_BADGEAGE") && codes(d).includes("DOUBLE_ENTREE"));
});

test("pause non badgée déduite, pause insuffisante, journée sans badgeage, absence", () => {
  const np = J({ badgeages: B(["09:00", "E"], ["17:30", "S"]) });
  assert.ok(codes(np).includes("PAUSE_NON_BADGEE")); assert.equal(np.valide, 480);
  const pi = J({ plage: { ...P, pause: 0 }, badgeages: B(["09:00", "E"], ["13:00", "S"], ["13:10", "E"], ["17:30", "S"]) });
  assert.ok(codes(pi).includes("PAUSE_INSUFFISANTE"));
  assert.ok(codes(J({})).includes("JOURNEE_SANS_BADGEAGE"));
  const cp = J({ absences: [{ type: "CP", demi: false }] });
  assert.deepEqual(codes(cp), []); assert.equal(cp.paye, 480); assert.equal(cp.valide, 0);
  assert.equal(J({ absences: [{ type: "Absence non rémunérée", demi: false }] }).paye, 0);
  assert.ok(codes(J({ absences: [{ type: "CP", demi: false }], badgeages: B(["09:00", "E"], ["12:00", "S"]) })).includes("BADGEAGE_PENDANT_ABSENCE"));
});

test("nuit, dimanche, férié, repos insuffisant, amplitude, hors planning, futur", () => {
  const nuit = J({ plage: { debut: "22:00", fin: "06:00", pause: 30, source: "cycle" }, badgeages: B(["22:00", "E"], ["02:00", "S"], ["02:30", "E"], ["06:00", "S"]) });
  assert.equal(nuit.nuit, 450); assert.equal(nuit.valide, 450); assert.ok(nuit.variables.some((x) => x.code === "NUIT" && x.quantite === 7.5));
  assert.equal(minutesNuit(20 * 60, 22 * 60, 21, 6), 60);
  const dim = J({ date: "2026-11-15", badgeages: B(["09:00", "E"], ["12:30", "S"], ["13:00", "E"], ["17:30", "S"]) });
  assert.equal(dim.dimancheMin, 480); assert.ok(dim.variables.some((x) => x.code === "DIMANCHE"));
  assert.ok(J({ ferie: true, badgeages: B(["09:00", "E"], ["12:30", "S"], ["13:00", "E"], ["17:30", "S"]) }).variables.some((x) => x.code === "FERIE"));
  assert.ok(codes(J({ derniereSortieVeille: -60, badgeages: B(["08:00", "E"], ["12:30", "S"], ["13:00", "E"], ["17:30", "S"]) })).includes("REPOS_INSUFFISANT")); // sortie veille 23 h
  assert.ok(codes(J({ badgeages: B(["06:00", "E"], ["12:00", "S"], ["13:00", "E"], ["20:00", "S"]) })).includes("AMPLITUDE"));
  assert.ok(codes(J({ plage: null, badgeages: B(["09:00", "E"], ["12:00", "S"]) })).includes("TRAVAIL_HORS_PLANNING"));
  assert.ok(codes(J({ date: "2026-12-01", badgeages: B(["09:00", "E"], ["12:00", "S"]) })).includes("BADGEAGE_FUTUR"));
});

test("semaine : heures supplémentaires (temps plein) et complémentaires (temps partiel)", () => {
  const jour = (min: number) => ({ ...J({}), valide: min, paye: min, anomalies: [] });
  const tp = calculerSemaine([jour(600), jour(600), jour(600), jour(600), jour(300)], 1, R); // 45 h
  assert.equal(tp.hs25, 480); assert.equal(tp.hs50, 120);
  const pt = calculerSemaine([jour(420), jour(420), jour(420), jour(420)], 0.8, R); // 28 h contrat, 28 h travaillées
  assert.equal(pt.hc10 + pt.hc25, 0);
  const pt2 = calculerSemaine([jour(480), jour(480), jour(480), jour(480)], 0.8, R); // 32 h → 4 h complémentaires
  assert.equal(pt2.hc10, 168); assert.equal(pt2.hc25, 72);
  assert.ok(calculerSemaine([jour(600), jour(600), jour(600), jour(600), jour(600)], 1, R).anomalies.some((a) => a.code === "DUREE_SEMAINE"));
});

test("règles : la valeur du référentiel l'emporte, avec sa source ; conflit signalé", () => {
  const base: Regle = { id: 1, code: "GTA_TOLERANCE_RETARD", nom: "", description: "", categorie: "autre", origine: "accord", reference: "Accord magasins 2026", url: "", datePublication: null, dateEffet: "2026-01-01", dateFin: null, population: "*", valeur: 10, unite: "min", conditions: "", priorite: 0, statut: "valide", fictive: false, version: 1, idAuteur: null, idValideur: null };
  const r = reglesGta([base], "2026-11-16", "Employé N2");
  assert.equal(r.GTA_TOLERANCE_RETARD.valeur, 10); assert.match(r.GTA_TOLERANCE_RETARD.source, /Accord magasins/); assert.equal(r.GTA_TOLERANCE_RETARD.fictive, false);
  const c = reglesGta([base, { ...base, id: 2, valeur: 15, reference: "Note de service" }], "2026-11-16", "x");
  assert.equal(c.GTA_TOLERANCE_RETARD.conflit, true);
  const retard = calculerJournee({ date: "2026-11-16", aujourdhui: "2026-11-18", plage: P, badgeages: B(["09:08", "E"], ["12:30", "S"], ["13:00", "E"], ["17:30", "S"]), absences: [], ferie: false, derniereSortieVeille: null, regles: r });
  assert.equal(retard.retard, 0);
  assert.ok(REGLES_GTA_DEMO.every((x) => x.reference.length > 5));
});

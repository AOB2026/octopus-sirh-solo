import { test } from "node:test";
import assert from "node:assert/strict";
import { CYCLES_DEFAUT, compatibilite, heuresJour, heuresMoyennes, heuresSemaine, minutesDeNuit, plageDuJour, verifierCycle, verifierDateEffet, cycleParDefaut, type DefCycle, type Plage } from "../src/lib/cycles";

const J = (debut: string, fin: string, pause = 60): Plage => ({ debut, fin, pause });
const cyc = (semaines: Plage[][], code = "TEST"): DefCycle => ({ code, libelle: "Test", description: "", semaines });
const lv = (p: Plage): Plage[] => [p, p, p, p, p, null, null];

test("durées : jour, semaine, moyenne, nuit", () => {
  assert.equal(heuresJour(J("09:00", "17:00")), 7);
  assert.equal(heuresJour(J("21:00", "04:30", 30)), 7); // passage de minuit
  assert.equal(heuresJour(null), 0);
  assert.equal(heuresSemaine(lv(J("09:00", "17:00"))), 35);
  assert.equal(heuresMoyennes(cyc([lv(J("09:00", "17:00")), lv(J("09:00", "18:00"))])), 37.5);
  assert.equal(minutesDeNuit(J("21:00", "04:30", 30)!), 450);
  assert.equal(minutesDeNuit(J("05:00", "13:00")!), 60);
  assert.equal(minutesDeNuit(J("09:00", "17:00")!), 0);
});

test("cycles fournis par défaut : tous valides, durées attendues", () => {
  for (const c of CYCLES_DEFAUT) assert.deepEqual(verifierCycle(c).erreurs, [], c.code);
  const h = Object.fromEntries(CYCLES_DEFAUT.map((c) => [c.code, heuresMoyennes(c)]));
  assert.equal(h["STD-35"], 35); assert.equal(h["BUREAU-39"], 39); assert.equal(h["MATIN-35"], 35); assert.equal(h["ALTERNE-2S"], 35);
  assert.equal(h["MAGASIN-SAM"], 35); assert.equal(h["NUIT-35"], 35); assert.equal(h["TP80-4J"], 28); assert.equal(h["TP50-MATIN"], 17.5);
  assert.ok(verifierCycle(CYCLES_DEFAUT.find((c) => c.code === "NUIT-35")!).alertes.some((a) => /nuit/.test(a)));
  assert.equal(cycleParDefaut(1), "STD-35"); assert.equal(cycleParDefaut(0.8), "TP80-4J"); assert.equal(cycleParDefaut(0.5), "TP50-MATIN"); assert.equal(cycleParDefaut(0.6), null);
});

test("contrôles légaux : durées maximales, pause, repos quotidien et hebdomadaire", () => {
  const e = (c: DefCycle) => verifierCycle(c).erreurs.join(" | ");
  assert.match(e(cyc([lv(J("07:00", "19:00", 60))])), /quotidienne maximale de 10 h/);
  assert.match(e(cyc([lv(J("08:00", "15:00", 0))])), /pause d'au moins 20 minutes/);
  assert.match(e(cyc([[J("08:00", "18:30", 30), J("08:00", "18:30", 30), J("08:00", "18:30", 30), J("08:00", "18:30", 30), J("08:00", "18:30", 30), null, null]])), /48 h/);
  // 45 h chaque semaine : sous 48 h mais au-dessus de 44 h en moyenne
  assert.match(e(cyc([lv(J("08:00", "18:00", 60))])), /44 h en moyenne/);
  // fin 22 h puis reprise 6 h : 8 h de repos
  assert.match(e(cyc([[J("14:00", "22:00", 30), J("06:00", "13:00", 30), null, null, null, null, null]])), /11 h consécutives/);
  // bouclage : dimanche soir puis lundi matin
  assert.match(e(cyc([[J("06:00", "12:00", 0), null, null, null, null, null, J("15:00", "23:00", 30)]])), /entre le dimanche et le lundi/);
  // 7 jours sur 7
  const p = J("09:00", "14:00", 0);
  assert.match(e(cyc([[p, p, p, p, p, p, p]])), /repos hebdomadaire/);
  // 6 jours puis 1 repos, mais 2 semaines enchaînées : repos lundi S1, repos dimanche S2 → 12 jours de suite
  assert.match(e(cyc([[null, p, p, p, p, p, p], [p, p, p, p, p, p, null]])), /12 jours travaillés consécutifs/);
  assert.match(e(cyc([lv(null)])), /aucun jour travaillé/);
  assert.match(e(cyc([lv(J("9h", "17:00"))])), /Heure invalide/);
  assert.match(e(cyc([lv(J("09:00", "17:00"))], "abc")), /Code attendu/);
  assert.match(e(cyc([])), /1 à 12 semaines/);
  assert.ok(verifierCycle(cyc([[null, null, null, null, null, null, J("09:00", "13:00", 0)]])).alertes.some((a) => /dimanche/.test(a)));
});

test("compatibilité avec le contrat : temps partiel, temps plein, mineurs, stagiaires, prestataires", () => {
  const std = CYCLES_DEFAUT.find((c) => c.code === "STD-35")!, tp80 = CYCLES_DEFAUT.find((c) => c.code === "TP80-4J")!, nuit = CYCLES_DEFAUT.find((c) => c.code === "NUIT-35")!, b39 = CYCLES_DEFAUT.find((c) => c.code === "BUREAU-39")!;
  const adulte = { typeContrat: "CDI", tauxTemps: 1, dateNaissance: "1990-05-10" };
  assert.deepEqual(compatibilite(std, adulte, "2026-11-01"), { erreurs: [], alertes: [] });
  assert.match(compatibilite(tp80, adulte, "2026-11-01").erreurs[0], /temps plein/);
  assert.match(compatibilite(std, { ...adulte, tauxTemps: 0.8 }, "2026-11-01").erreurs[0], /avenant/);
  assert.deepEqual(compatibilite(tp80, { ...adulte, tauxTemps: 0.8 }, "2026-11-01").erreurs, []);
  assert.equal(compatibilite(b39, adulte, "2026-11-01").alertes.length, 1);
  assert.match(compatibilite(b39, { ...adulte, typeContrat: "Stage" }, "2026-11-01").erreurs[0], /Stagiaire/);
  assert.match(compatibilite(nuit, { typeContrat: "Alternance", tauxTemps: 1, dateNaissance: "2009-03-01" }, "2026-11-01").erreurs[0], /mineur/);
  assert.deepEqual(compatibilite(nuit, { typeContrat: "Alternance", tauxTemps: 1, dateNaissance: "2008-10-31" }, "2026-11-01").erreurs, []); // 18 ans la veille
  assert.match(compatibilite(std, { ...adulte, typeContrat: "Freelance" }, "2026-11-01").erreurs[0], /prestataire/);
});

test("calendrier : semaine du cycle et horaire d'un jour", () => {
  const alt = CYCLES_DEFAUT.find((c) => c.code === "ALTERNE-2S")!;
  // affectation au mercredi 4 novembre 2026 : la semaine du 2 novembre est la semaine 1
  assert.equal(plageDuJour(alt, "2026-11-04", "2026-11-05").plage!.debut, "06:00");
  assert.equal(plageDuJour(alt, "2026-11-04", "2026-11-09").plage!.debut, "13:00");
  assert.equal(plageDuJour(alt, "2026-11-04", "2026-11-16").semaine, 0);
  assert.equal(plageDuJour(alt, "2026-11-04", "2026-11-08").plage, null); // dimanche
});

test("date d'effet : embauche, fin de contrat, horizon, rétroactivité du robot", () => {
  const b = { dateRef: "2026-11-10", dateEmbauche: "2024-01-15", dateFin: null, parRobot: true };
  assert.equal(verifierDateEffet({ ...b, dateEffet: "2026-12-01" }), null);
  assert.equal(verifierDateEffet({ ...b, dateEffet: "2026-10-15" }), null);
  assert.match(verifierDateEffet({ ...b, dateEffet: "2026-09-01" })!, /rétroactive/);
  assert.equal(verifierDateEffet({ ...b, parRobot: false, dateEffet: "2026-09-01" }), null);
  assert.match(verifierDateEffet({ ...b, dateEffet: "2023-12-01", parRobot: false })!, /embauche/);
  assert.match(verifierDateEffet({ ...b, dateFin: "2026-11-30", dateEffet: "2026-12-01" })!, /fin du contrat/);
  assert.match(verifierDateEffet({ ...b, dateEffet: "2028-01-01" })!, /plus d'un an/);
  assert.match(verifierDateEffet({ ...b, dateEffet: "2026-02-30x" })!, /invalide/);
});

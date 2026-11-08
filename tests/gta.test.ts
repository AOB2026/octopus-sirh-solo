import { test } from "node:test";
import assert from "node:assert/strict";
import { joursFeries, compterJoursOuvres, estJourOuvre, semaineDe, moisDe, chevauche, ancienneteEnMois, ageEnAnnees, libelleAnciennete, joursOuvresDansBornes } from "../src/lib/gta";

test("jours fériés 2026 (Pâques le 5 avril)", () => {
  const f = joursFeries(2026);
  for (const j of ["2026-01-01", "2026-04-06", "2026-05-01", "2026-05-08", "2026-05-14", "2026-05-25", "2026-07-14", "2026-08-15", "2026-11-01", "2026-11-11", "2026-12-25"]) assert.ok(f.has(j), j);
  assert.equal(f.size, 11);
});
test("jours fériés 2025 (Pâques le 20 avril) et 2024 (31 mars)", () => {
  assert.ok(joursFeries(2025).has("2025-04-21"));
  assert.ok(joursFeries(2025).has("2025-05-29")); // Ascension
  assert.ok(joursFeries(2024).has("2024-04-01"));
});
test("jours ouvrés : semaine simple, week-end, fériés", () => {
  assert.equal(compterJoursOuvres("2026-11-02", "2026-11-06"), 5);   // lundi à vendredi
  assert.equal(compterJoursOuvres("2026-11-07", "2026-11-08"), 0);   // samedi, dimanche
  assert.equal(compterJoursOuvres("2026-11-09", "2026-11-13"), 4);   // 11 novembre (mercredi) férié
  assert.equal(compterJoursOuvres("2026-05-01", "2026-05-15"), 8);   // 1er, 8 et 14 mai fériés : 11 jours ouvrables moins 3
  assert.equal(compterJoursOuvres("2026-11-06", "2026-11-02"), 0);   // dates inversées
  assert.equal(compterJoursOuvres("2026-12-24", "2027-01-04"), 6);   // 24 déc., 28 à 31 déc. et 4 janv. (25 déc. et 1er janv. fériés)
});
test("jour ouvré unique", () => {
  assert.ok(estJourOuvre("2026-11-04"));
  assert.ok(!estJourOuvre("2026-11-11"));
});
test("semaine et mois", () => {
  assert.deepEqual(semaineDe("2026-11-08"), { debut: "2026-11-02", fin: "2026-11-08" }); // dimanche
  assert.deepEqual(semaineDe("2026-11-04"), { debut: "2026-11-02", fin: "2026-11-08" });
  assert.deepEqual(semaineDe("2026-11-02"), { debut: "2026-11-02", fin: "2026-11-08" });
  assert.deepEqual(moisDe("2026-02-10"), { debut: "2026-02-01", fin: "2026-02-28" });
  assert.deepEqual(moisDe("2024-02-10"), { debut: "2024-02-01", fin: "2024-02-29" });
});
test("chevauchement", () => {
  assert.ok(chevauche("2026-11-02", "2026-11-06", "2026-11-06", "2026-11-10"));
  assert.ok(!chevauche("2026-11-02", "2026-11-05", "2026-11-06", "2026-11-10"));
});
test("intersection avec une période", () => {
  assert.equal(joursOuvresDansBornes("2026-10-28", "2026-11-04", "2026-11-01", "2026-11-30"), 3); // 2, 3, 4 nov.
});
test("ancienneté et âge à une date de référence", () => {
  assert.equal(ancienneteEnMois("2022-02-01", "2026-11-08"), 57);
  assert.equal(ancienneteEnMois("2022-12-25", "2026-11-08"), 46);
  assert.equal(libelleAnciennete(57), "4 ans et 9 mois");
  assert.equal(libelleAnciennete(12), "1 an");
  assert.equal(libelleAnciennete(3), "3 mois");
  assert.equal(ageEnAnnees("1981-11-24", "2026-11-08"), 44);
  assert.equal(ageEnAnnees("1981-11-08", "2026-11-08"), 45);
});

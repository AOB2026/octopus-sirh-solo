import { test } from "node:test";
import assert from "node:assert/strict";
import { construireCalendrier, categorieAbsence, compterCodes, joursDansMois } from "../src/lib/calendrier-paie";

test("Février 2026 : 28 jours, lettres des jours, week-ends en repos", () => {
  const c = construireCalendrier({ annee: 2026, mois: 2, absences: [] });
  assert.equal(c.jours.length, 28);
  assert.equal(c.jours[0].lettre, "D"); // 1er février 2026 = dimanche
  assert.equal(c.jours[0].code, "RE");
  assert.equal(c.jours[1].lettre, "L");
  assert.equal(c.jours[1].code, "TR");
  assert.equal(c.aAbsence, false);
  assert.equal(compterCodes(c).TR, 20);
  assert.equal(joursDansMois(2028, 2), 29);
});

test("Mois de 30 jours (avril 2026) : lundi de Pâques férié, congé à cheval sur mars et avril découpé", () => {
  const c = construireCalendrier({ annee: 2026, mois: 4, absences: [{ type: "CP", debut: "2026-03-30", fin: "2026-04-03" }] });
  assert.equal(c.jours.length, 30);
  assert.equal(c.jours.find((j) => j.date === "2026-04-06")?.code, "FER");
  assert.deepEqual(c.jours.slice(0, 3).map((j) => j.code), ["CP", "CP", "CP"]);
  assert.equal(c.jours[3].code, "RE"); // samedi 4 avril
  assert.ok(c.legende.some((l) => l.code === "CP"));
  assert.equal(c.aAbsence, true);
});

test("Mois de 31 jours (juillet 2026) : 14 juillet férié, maladie affichée en catégorie générique", () => {
  const c = construireCalendrier({ annee: 2026, mois: 7, absences: [{ type: "Maladie", debut: "2026-07-20", fin: "2026-07-22" }] });
  assert.equal(c.jours.length, 31);
  assert.equal(c.jours[13].code, "FER");
  assert.equal(c.jours[19].code, "MAL");
  assert.equal(c.jours[19].libelle, "Absence maladie"); // aucun motif médical
  assert.ok(!JSON.stringify(c).includes("Maladie"));
});

test("Demi-journée, absence en heures, entrée en cours de mois", () => {
  const c = construireCalendrier({ annee: 2026, mois: 3, dateEntree: "2026-03-10", absences: [
    { type: "RTT", debut: "2026-03-12", fin: "2026-03-12", demi: "apres_midi" },
    { type: "Autre", debut: "2026-03-13", fin: "2026-03-13", heures: 2 },
  ] });
  assert.equal(c.jours[8].code, "HC");
  const j12 = c.jours[11];
  assert.deepEqual(j12.demi, { matin: "TR", apresMidi: "RTT" });
  assert.equal(compterCodes(c).RTT, 0.5);
  assert.equal(c.jours[12].code, "TR");
  assert.equal(c.jours[12].heuresAbsence, 2);
  assert.match(c.jours[12].libelle, /2 h/);
});

test("Cycle horaire : les jours de repos du cycle sont en repos ; affichage paramétrable", () => {
  const p = { debut: "08:00", fin: "15:00", pause: 30 };
  const cycle = { dateDebut: "2026-01-05", semaines: [[p, p, p, p, null, p, null]] }; // vendredi et dimanche non travaillés
  const c = construireCalendrier({ annee: 2026, mois: 5, absences: [], cycle, affichage: "si_absence" });
  assert.equal(c.jours.find((j) => j.date === "2026-05-15")?.code, "RE"); // vendredi
  assert.equal(c.jours.find((j) => j.date === "2026-05-16")?.code, "TR"); // samedi
  assert.equal(c.affiche, false);
  assert.equal(construireCalendrier({ annee: 2026, mois: 5, absences: [], affichage: "jamais" }).affiche, false);
});

test("Catégories génériques", () => {
  assert.equal(categorieAbsence("Absence non rémunérée"), "ABS");
  assert.equal(categorieAbsence("Accident du travail"), "AT");
  assert.equal(categorieAbsence("Congé paternité"), "PAT");
  assert.equal(categorieAbsence("Congés payés"), "CP");
});

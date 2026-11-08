import { test } from "node:test";
import assert from "node:assert/strict";
import { genererAlertes, urgenceDe, ajouterMois, finPeriodeEssai, familleClassification, type PersonneAlerte } from "../src/lib/alertes";

const p = (o: Partial<PersonneAlerte> = {}): PersonneAlerte => ({
  idCollaborateur: 1, nom: "DUPONT", prenom: "Anne", codeService: "RH", typeContrat: "CDI",
  niveauClassification: "Employé N1", dateEmbauche: "2015-06-15", dateFinContrat: null, ...o,
});
const REF = "2026-11-08";

test("couleurs : rouge < 15 j, orange < 30 j, vert sinon", () => {
  assert.equal(urgenceDe(0), "rouge"); assert.equal(urgenceDe(14), "rouge");
  assert.equal(urgenceDe(15), "orange"); assert.equal(urgenceDe(29), "orange");
  assert.equal(urgenceDe(30), "vert"); assert.equal(urgenceDe(60), "vert");
});
test("ajout de mois avec fin de mois", () => {
  assert.equal(ajouterMois("2022-01-31", 1), "2022-02-28");
  assert.equal(ajouterMois("2024-01-31", 1), "2024-02-29");
  assert.equal(ajouterMois("2022-11-30", 4), "2023-03-30");
  assert.equal(ajouterMois("2020-02-29", 12), "2021-02-28");
  assert.equal(ajouterMois("2025-12-15", 2), "2026-02-15");
});
test("fin de CDD : fenêtre de 60 jours et urgences", () => {
  const cas = (jours: number, urg: string | null) => {
    const fin = new Date(Date.UTC(2026, 10, 8 + jours)).toISOString().slice(0, 10);
    const a = genererAlertes([p({ typeContrat: "CDD", dateFinContrat: fin })], REF).filter((x) => x.type === "fin_contrat");
    assert.equal(a[0]?.urgence ?? null, urg, `${jours} j`);
  };
  cas(10, "rouge"); cas(15, "orange"); cas(29, "orange"); cas(45, "vert"); cas(60, "vert"); cas(61, null);
});
test("contrat échu : signalé pendant 90 jours, puis oublié", () => {
  const a = genererAlertes([p({ typeContrat: "Stage", dateFinContrat: "2026-10-30" })], REF);
  assert.equal(a.length, 1); assert.equal(a[0].type, "contrat_echu"); assert.equal(a[0].urgence, "rouge");
  assert.match(a[0].detail, /échu depuis 9 jours/);
  assert.equal(genererAlertes([p({ typeContrat: "Stage", dateFinContrat: "2026-08-01" })], REF).length, 0);
  assert.equal(genererAlertes([p({ typeContrat: "CDD", dateFinContrat: null })], REF).length, 0, "CDD sans date : pas d'alerte");
});
test("période d'essai : 2 mois employé, 3 mois TAM, 4 mois cadre, CDI uniquement", () => {
  assert.equal(finPeriodeEssai(p({ dateEmbauche: "2026-09-10" })), "2026-11-10");
  assert.equal(finPeriodeEssai(p({ niveauClassification: "TAM N2", dateEmbauche: "2026-08-10" })), "2026-11-10");
  assert.equal(finPeriodeEssai(p({ niveauClassification: "Cadre", dateEmbauche: "2026-07-10" })), "2026-11-10");
  assert.equal(finPeriodeEssai(p({ niveauClassification: "Cadre dirigeant", dateEmbauche: "2026-07-10" })), "2026-11-10");
  assert.equal(finPeriodeEssai(p({ typeContrat: "CDD", dateEmbauche: "2026-09-10" })), null);
  assert.equal(familleClassification("Niveau inconnu"), null);
  const a = genererAlertes([p({ dateEmbauche: "2026-09-10" })], REF).filter((x) => x.type === "fin_essai");
  assert.equal(a.length, 1); assert.equal(a[0].joursRestants, 2); assert.equal(a[0].urgence, "rouge");
  assert.equal(genererAlertes([p({ dateEmbauche: "2026-06-10" })], REF).filter((x) => x.type === "fin_essai").length, 0, "essai déjà terminé");
});
test("anniversaires d'ancienneté : 1, 5, 10, 15, 20 ans", () => {
  const a = genererAlertes([p({ dateEmbauche: "2021-11-20" })], REF);
  assert.deepEqual(a.map((x) => [x.type, x.detail]), [["anciennete", "5 ans d'ancienneté"]]);
  assert.equal(a[0].joursRestants, 12);
  assert.equal(genererAlertes([p({ dateEmbauche: "2022-11-20" })], REF).filter((x) => x.type === "anciennete").length, 0, "4 ans : pas un palier");
});

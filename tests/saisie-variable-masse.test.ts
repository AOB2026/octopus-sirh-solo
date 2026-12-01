import { test } from "node:test";
import assert from "node:assert/strict";
import { controleValeurVariable } from "../src/lib/saisie-variable";
import { lireCellule } from "../src/lib/gta-masse-db";

// Correctif du 01/12 : saisie en masse, mode « Variables » — champ « Valeur à saisir » obligatoire et contrôlé.
test("Valeur à saisir : obligatoire, numérique ou décimale, positive", () => {
  assert.match(controleValeurVariable("")!, /Renseignez la valeur/);
  assert.match(controleValeurVariable("   ")!, /Renseignez la valeur/);
  assert.equal(controleValeurVariable("2"), null);
  assert.equal(controleValeurVariable("1,5"), null);
  assert.equal(controleValeurVariable("1.25"), null);
  assert.match(controleValeurVariable("abc")!, /pas une valeur valide/);
  assert.match(controleValeurVariable("-3")!, /pas une valeur valide/);
  assert.match(controleValeurVariable("1,555")!, /deux décimales/);
  assert.match(controleValeurVariable("0")!, /supérieure à 0/);
});

test("Côté serveur : quantité décimale lue, quantité négative refusée", () => {
  assert.deepEqual(lireCellule("variables", "1,5"), { mode: "variables", quantite: 1.5 });
  assert.ok("erreur" in lireCellule("variables", "-2", "PANIER"));
  assert.deepEqual(lireCellule("variables", "-20", "REGULARISATION"), { mode: "variables", quantite: -20 }, "la régularisation reste possible en négatif");
  assert.equal(controleValeurVariable("-20", true), null);
  assert.ok("erreur" in lireCellule("variables", "x"));
});

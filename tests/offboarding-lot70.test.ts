import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES_TACHE, preavisMois, procedureSortie, sortieConseillee, tachesProcedure } from "../src/lib/offboarding";
import { MOTIFS_SORTIE } from "../src/lib/pilotage";

test("préavis IDCC 2216 selon le motif, la catégorie et l'ancienneté", () => {
  assert.equal(preavisMois("Démission", "Employé", 3), 1); assert.equal(preavisMois("Démission", "Agent de maîtrise", 60), 2); assert.equal(preavisMois("Démission", "Cadre", 1), 3);
  assert.equal(preavisMois("Licenciement", "Employé", 12), 1); assert.equal(preavisMois("Licenciement", "Employé", 30), 2); assert.equal(preavisMois("Licenciement économique", "Cadre", 30), 3);
  assert.equal(preavisMois("Retraite", "Cadre", 200), 6); assert.equal(preavisMois("Fin de CDD", "Employé", 10), null);
});

test("chaque motif : démarche, délais et checklist catégorisée", () => {
  for (const m of MOTIFS_SORTIE) {
    const p = procedureSortie(m, "Employé", 36);
    assert.ok(p.demarche.length >= 2 && p.delais.length >= 1 && p.taches.length >= 5, m);
    assert.ok(p.taches.every((t) => (CATEGORIES_TACHE as readonly string[]).includes(t.categorie)), m);
    assert.equal(new Set(p.taches.map((t) => t.libelle)).size, p.taches.length, `${m} : pas de doublon`);
  }
  const rc = procedureSortie("Rupture conventionnelle", "Cadre", 50);
  assert.ok(rc.delais.some((d) => /15 jours calendaires/.test(d.valeur)) && rc.taches.some((t) => /TéléRC/.test(t.libelle)));
  const eco = procedureSortie("Licenciement économique", "Employé", 40);
  assert.ok(eco.demarche.some((x) => /CSP/.test(x)) && eco.delais.some((d) => /7 jours ouvrables/.test(d.valeur)));
  // Dates
  assert.equal(sortieConseillee("Démission", "2026-11-24", procedureSortie("Démission", "Cadre", 10)), "2027-02-24");
  assert.equal(sortieConseillee("Rupture conventionnelle", "2026-11-24", rc), "2026-12-31");
  const t = tachesProcedure(procedureSortie("Démission", "Employé", 10), "2026-12-31");
  assert.ok(t.some((x) => x.echeance === "2027-01-05" && /DSN/.test(x.libelle)), "DSN dans les 5 jours");
});

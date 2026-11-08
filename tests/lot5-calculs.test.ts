import { test } from "node:test";
import assert from "node:assert/strict";
import { construireArbre, type Noeud } from "../src/lib/organigramme";
import { statistiquesEffectifs, tranchesAge, type PersonneStats } from "../src/lib/effectifs";
import { etatVisite, prochaineEcheance } from "../src/lib/visites";

const n = (id: number, idManager: number | null, service = "RH", nom = `N${id}`): Noeud => ({ id, prenom: `P${id}`, nom, poste: "Poste", service, idManager });

test("organigramme : arbre simple, tri et total", () => {
  const r = construireArbre([n(1, null), n(2, 1, "RH", "B"), n(3, 1, "RH", "A"), n(4, 2)]);
  assert.equal(r.racines.length, 1); assert.equal(r.total, 4);
  assert.deepEqual(r.racines[0].enfants.map((e) => e.id), [3, 2], "enfants triés par nom");
  assert.equal(r.racines[0].enfants[1].enfants[0].id, 4);
  assert.deepEqual(r.anomalies, []);
});
test("organigramme : manager introuvable, auto-référence et boucle ne perdent personne", () => {
  const r = construireArbre([n(1, 99), n(2, 2), n(3, 4), n(4, 3), n(5, 1)]);
  const compte = (a: { enfants: unknown[] }): number => 1 + (a.enfants as { enfants: unknown[] }[]).reduce((s, e) => s + compte(e), 0);
  assert.equal(r.racines.reduce((s, x) => s + compte(x), 0), 5, "les 5 personnes apparaissent exactement une fois");
  assert.ok(r.anomalies.some((a) => /introuvable/.test(a)) && r.anomalies.some((a) => /propre manager/.test(a)) && r.anomalies.some((a) => /boucle/.test(a)));
});
test("organigramme : filtre par service, manager externe signalé", () => {
  const r = construireArbre([n(1, null, "DIR"), n(2, 1, "IT"), n(3, 2, "IT"), n(4, 1, "RH")], "IT");
  assert.equal(r.total, 2); assert.equal(r.racines.length, 1);
  assert.equal(r.racines[0].id, 2); assert.equal(r.racines[0].managerExterne?.service, "DIR");
  assert.equal(r.racines[0].enfants[0].id, 3);
  assert.equal(construireArbre([n(1, null)], "INCONNU").total, 0);
});

const p = (o: Partial<PersonneStats>): PersonneStats => ({ typeContrat: "CDI", codeService: "RH", niveauClassification: "Cadre", dateNaissance: "1990-01-01", dateEmbauche: "2020-01-01", ...o });
test("effectifs : tranches d'âge de 5 ans", () => {
  assert.deepEqual(tranchesAge([22, 24, 25, 39, 40]), [{ cle: "20-24", n: 2 }, { cle: "25-29", n: 1 }, { cle: "30-34", n: 0 }, { cle: "35-39", n: 1 }, { cle: "40-44", n: 1 }]);
  assert.deepEqual(tranchesAge([]), []);
});
test("effectifs : répartitions, ancienneté moyenne, taux de précarité", () => {
  const s = statistiquesEffectifs([p({}), p({ typeContrat: "CDD", codeService: "IT" }), p({ typeContrat: "Stage", codeService: "IT" }), p({ typeContrat: "Alternance" }), p({ typeContrat: "Freelance" })], "2026-01-01");
  assert.equal(s.total, 5); assert.equal(s.precaires, 3); assert.equal(s.tauxPrecaires, 60);
  assert.deepEqual(s.parContrat.find((c) => c.cle === "CDI"), { cle: "CDI", n: 1 });
  assert.equal(s.parService.find((c) => c.cle === "IT")!.n, 2);
  assert.equal(s.ageMoyen, 36);
  assert.equal(s.ancienneteParService[0].moyenneAnnees, 6);
  assert.equal(statistiquesEffectifs([], "2026-01-01").tauxPrecaires, 0, "pas de division par zéro");
});
test("visites : échéance à 5 ans, statuts et fenêtre de 90 jours", () => {
  assert.equal(prochaineEcheance("2021-11-20"), "2026-11-20");
  assert.equal(etatVisite(null, "2026-11-08").statut, "jamais");
  const e = (d: string) => etatVisite({ date: d, type: "périodique" }, "2026-11-08");
  assert.equal(e("2021-11-20").statut, "a_planifier"); assert.equal(e("2021-11-20").joursRestants, 12);
  assert.equal(e("2021-11-01").statut, "en_retard");
  assert.equal(e("2022-02-06").statut, "a_planifier", "échéance le 06/02/2027 = 90 jours pile");
  assert.equal(e("2022-02-07").statut, "a_jour", "91 jours : encore à jour");
  assert.equal(e("2025-06-01").statut, "a_jour");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { alertesComplementaires } from "../src/lib/alertes";
import { telephonePro } from "../src/lib/organisation";

test("alertes complémentaires : visite, habilitation, congés, entretien professionnel", () => {
  const p = { idCollaborateur: 1, prenom: "A", nom: "B", codeService: "LOG", dateEmbauche: "2022-12-10", soldeCp: 27, typeContrat: "CDI" };
  const a = alertesComplementaires([{ personne: p, derniereVisite: "2021-12-01", habilitations: [{ libelle: "CACES 3", expiration: "2026-11-01" }, { libelle: "SST", expiration: "2028-01-01" }] }], "2026-11-20");
  const t = (x: string) => a.filter((y) => y.type === x);
  assert.equal(t("visite_medicale").length, 1); assert.equal(t("visite_medicale")[0].urgence, "rouge", "visite en retard");
  assert.equal(t("habilitation").length, 1); assert.match(t("habilitation")[0].detail, /CACES 3 expirée/);
  assert.equal(t("solde_cp")[0].echeance, "2027-05-31");
  assert.equal(t("entretien_pro")[0].echeance, "2026-12-10", "4 ans d'ancienneté");
  const b = alertesComplementaires([{ personne: { ...p, soldeCp: 10, dateEmbauche: "2026-07-01" }, derniereVisite: null, habilitations: [] }], "2026-11-20");
  assert.match(b.find((x) => x.type === "visite_medicale")!.detail, /jamais réalisée/);
  assert.ok(!b.some((x) => x.type === "solde_cp"));
  assert.match(telephonePro(1004), /^01 84 60 \d{2} 04$/);
});

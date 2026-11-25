import { test } from "node:test";
import assert from "node:assert/strict";
import { sûr } from "../src/lib/bulletin-pdf";

test("PDF : espaces insécables et puces lisibles (pas de « ? »)", () => {
  const montant = (24600).toLocaleString("fr-FR", { minimumFractionDigits: 2 });
  assert.equal(sûr(montant), "24 600,00");
  assert.equal(sûr("18505 •••••••• 91"), "18505 ******** 91");
  assert.equal(sûr("prix : ok"), "prix : ok");
});

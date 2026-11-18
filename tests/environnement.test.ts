import { test } from "node:test";
import assert from "node:assert/strict";
import { urlBase, dossierPglite, estRecette } from "../src/lib/environnement";

test("recette : la base de production (DATABASE_URL) n'est jamais utilisée", () => {
  const sauve = { ...process.env };
  try {
    process.env.DATABASE_URL = "postgres://prod"; delete process.env.DATABASE_URL_RECETTE; delete process.env.ENVIRONNEMENT;
    assert.equal(urlBase(), "postgres://prod"); assert.equal(estRecette(), false); assert.equal(dossierPglite(), "./.data");
    process.env.ENVIRONNEMENT = "recette";
    assert.equal(urlBase(), undefined, "sans DATABASE_URL_RECETTE : PGlite locale");
    assert.equal(dossierPglite(), "./.data-recette");
    process.env.DATABASE_URL_RECETTE = "postgres://recette";
    assert.equal(urlBase(), "postgres://recette");
  } finally { process.env = sauve; }
});

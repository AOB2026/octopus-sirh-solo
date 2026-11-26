import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { CAHIERS, nbEtapes, synthese } from "../src/lib/cahiers-recette";
import { campagneRecette, cloreCampagneRecette, creerCampagneRecette, noterCas } from "../src/lib/recette-db";

test("catalogue : codes uniques, étapes avec action et résultat attendu, parcours automatisé référencé", () => {
  assert.equal(new Set(CAHIERS.map((c) => c.code)).size, CAHIERS.length);
  assert.ok(CAHIERS.length >= 10 && nbEtapes() >= 40);
  for (const c of CAHIERS) for (const e of c.etapes) assert.ok(e.action.length > 10 && e.attendu.length > 5, c.code);
  assert.ok(CAHIERS.every((c) => /\.js$/.test(c.e2e)));
  const s = synthese([{ cas: "GTA-01", etape: 1, statut: "OK" }, { cas: "GTA-01", etape: 2, statut: "KO" }]);
  assert.equal(s.ok, 1); assert.equal(s.ko, 1); assert.equal(s.reussite, 50);
  assert.equal(s.parCas.find((x) => x.code === "GTA-01")!.verdict, "KO");
});

test("campagne : notes OK / KO, KO commenté obligatoire, campagne close figée, droits", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  const [u] = await db.insert(schema.utilisateurs).values({ email: "rh@test.fr", motDePasseHash: "x", role: "RH_ADMIN" }).returning();
  const rh: Acteur = { idUtilisateur: u.id, idCollaborateur: null, role: "RH_ADMIN" }, col: Acteur = { ...rh, role: "COLLABORATEUR" };
  assert.equal((await creerCampagneRecette(db, col, "Recette")).ok, false);
  const c = await creerCampagneRecette(db, rh, "Recette des lots 73 à 79"); assert.ok(c.ok);
  const id = c.ok ? c.id : 0;
  assert.equal((await noterCas(db, rh, id, "GTA-01", [{ etape: 1, statut: "KO", commentaire: "" }])).ok, false, "KO sans commentaire refusé");
  assert.equal((await noterCas(db, rh, id, "XXX", [])).ok, false);
  assert.equal((await noterCas(db, rh, id, "GTA-01", [{ etape: 9, statut: "OK", commentaire: "" }])).ok, false);
  const r = await noterCas(db, rh, id, "GTA-01", [{ etape: 1, statut: "OK", commentaire: "" }, { etape: 2, statut: "KO", commentaire: "Le bouton ne change pas" }, { etape: 3, statut: "NT", commentaire: "" }]);
  assert.ok(r.ok && r.reussies === 1 && r.echecs === 1);
  assert.ok((await noterCas(db, rh, id, "GTA-01", [{ etape: 2, statut: "OK", commentaire: "corrigé" }])).ok, "nouvelle note : remplace l'ancienne");
  const d = await campagneRecette(db, id);
  assert.equal(d!.synthese.ok, 2); assert.equal(d!.synthese.ko, 0);
  assert.ok((await cloreCampagneRecette(db, rh, id)).ok);
  assert.equal((await noterCas(db, rh, id, "GTA-01", [{ etape: 4, statut: "OK", commentaire: "" }])).ok, false, "campagne close");
  assert.equal(d!.campagne.environnement, "production");
});

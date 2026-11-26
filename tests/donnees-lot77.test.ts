import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, gt } from "drizzle-orm";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerPostesDepuisCollaborateurs } from "../src/lib/entree-db";
import { chargerDemoRecrutement } from "../src/lib/demo/recrutement";
import { creerOffre } from "../src/lib/recrutement-db";
import { completerVisitesMedicales, FIN_CDD_PROLONGES, lierOffresAuxPositions, noteCorrespondance, positionLibre, prolongerCddEchus } from "../src/lib/donnees-lot77-db";

test("correspondance offre / position : service, mots de l'intitulé, contrat", () => {
  const o = { intitule: "Conseiller de vente", codeService: "VENTES", typeContrat: "CDI" };
  assert.equal(noteCorrespondance(o, { intitule: "Conseiller de vente", codeService: "VENTES", typeContrat: "CDI" }), 2 + 6 + 1);
  assert.equal(noteCorrespondance(o, { intitule: "Préparateur de commandes", codeService: "LOG", typeContrat: "CDI" }), 1);
});

test("données du lot 77 : CDD échus prolongés, visites médicales, offres reliées à une position, une seule fois", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const cdd = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.typeContrat, "CDD"));
  assert.ok(cdd.length > 10 && cdd.every((c) => c.dateFinContrat === FIN_CDD_PROLONGES), "le fichier source porte déjà la fin au 31/12/2028");
  await db.update(schema.collaborateurs).set({ dateFinContrat: "2025-06-30" }).where(eq(schema.collaborateurs.idCollaborateur, cdd[0].idCollaborateur));
  assert.equal(await prolongerCddEchus(db, "2026-11-26"), 1);
  assert.equal((await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, cdd[0].idCollaborateur)))[0].dateFinContrat, FIN_CDD_PROLONGES);
  assert.equal(await prolongerCddEchus(db, "2026-11-26"), 0, "une seule fois");

  const n = await completerVisitesMedicales(db, "2026-11-26");
  const salaries = new Set((await db.select().from(schema.visitesMedicales)).map((v) => v.idCollaborateur));
  assert.ok(n > 80 && salaries.size > 70, `${n} visites, ${salaries.size} salariés`);
  assert.equal((await db.select().from(schema.visitesMedicales).where(gt(schema.visitesMedicales.dateVisite, "2026-11-26"))).length, 0, "aucune visite dans le futur");
  assert.equal(await completerVisitesMedicales(db, "2026-11-26"), 0);

  await assurerPostesDepuisCollaborateurs(db);
  await chargerDemoRecrutement(db, "2026-11-26");
  const r = await lierOffresAuxPositions(db);
  const os = await db.select().from(schema.offres);
  assert.ok(os.length > 0 && os.every((o) => o.idPoste !== null), "toutes les offres sont reliées");
  assert.equal(new Set(os.map((o) => o.idPoste)).size, os.length, "une position par offre");
  assert.equal(r.liees, os.length);
  assert.deepEqual(await lierOffresAuxPositions(db), { liees: 0, creees: 0 });
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, 1012));
  const rh: Acteur = { idUtilisateur: u.id, idCollaborateur: 1012, role: "RH_ADMIN" };
  const c = await creerOffre(db, rh, { intitule: "Contrôleur de gestion", codeService: "COMPTA", idManager: null, typeContrat: "CDI", nbPostes: 1 });
  assert.ok(c.ok);
  const [o] = await db.select().from(schema.offres).where(eq(schema.offres.id, c.ok ? c.id : 0));
  assert.ok(o.idPoste, "nouvelle offre reliée automatiquement");
  assert.equal(await positionLibre(db, o.idPoste!), false, "position déjà prise par l'offre");
  assert.equal(await positionLibre(db, o.idPoste!, o.id), true);
  const [pourvue] = await db.select().from(schema.postes).where(eq(schema.postes.statut, "pourvu")).limit(1);
  assert.equal(await positionLibre(db, pourvue.id), false, "une position pourvue n'est pas proposée");
});

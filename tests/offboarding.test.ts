import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { avancement, tachesDepart } from "../src/lib/offboarding";
import { checklistDepart, cocherTache, suiviSorties } from "../src/lib/offboarding-db";
import { annulerSortie, declarerSortie } from "../src/lib/pilotage-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const REF = "2026-11-09";
test("modèle de tâches et avancement", () => {
  const t = tachesDepart("2026-12-31");
  assert.equal(t.length, 7);
  assert.equal(t[0].echeance, "2026-12-24");
  assert.deepEqual(avancement([{ fait: true, echeance: "2026-01-01" }, { fait: false, echeance: "2026-01-01" }, { fait: false, echeance: null }], REF), { faites: 1, total: 3, enRetard: 1, pct: 33 });
  assert.equal(avancement([], REF).pct, 0);
});

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  return db;
}
async function acteur(db: Db, role: string): Promise<Acteur> {
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, role));
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: role as Acteur["role"] };
}

test("sortie : checklist créée, droits de cochage, suivi, annulation", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN"), mg = await acteur(db, "MANAGER"), co = await acteur(db, "COLLABORATEUR");
  const [eq1] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idManager, mg.idCollaborateur!));
  const [autre] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.statut, "en_poste")).limit(1);
  assert.equal((await declarerSortie(db, rh, eq1.idCollaborateur, "2026-12-31", "Démission", REF)).ok, true);
  const l = await checklistDepart(db, rh, eq1.idCollaborateur);
  assert.equal(l.length, 15, "démission : checklist selon le motif");
  assert.equal((await checklistDepart(db, mg, eq1.idCollaborateur)).length, 15); // son manager la voit
  assert.equal((await checklistDepart(db, co, eq1.idCollaborateur)).length, 0); // pas un collègue
  const tMgr = l.find((t) => t.responsable === "Manager")!, tRh = l.find((t) => t.responsable === "RH")!;
  assert.equal((await cocherTache(db, mg, tMgr.id, true, REF)).ok, true);
  assert.equal((await cocherTache(db, mg, tRh.id, true, REF)).ok, false);
  assert.equal((await cocherTache(db, co, tRh.id, true, REF)).ok, false);
  assert.equal((await cocherTache(db, rh, tRh.id, true, REF)).ok, true);
  assert.equal((await cocherTache(db, rh, 99999, true, REF)).ok, false);
  const s = (await suiviSorties(db, rh, REF))!;
  assert.equal(s.aVenir.length, 1);
  assert.equal(s.aVenir[0].faites, 2);
  assert.equal(await suiviSorties(db, mg, REF), null);
  void autre;
  assert.equal((await annulerSortie(db, rh, eq1.idCollaborateur)).ok, true);
  assert.equal((await db.select().from(schema.offboardingTaches)).length, 0);
});

test("contrats échus non traités listés", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN");
  const s = (await suiviSorties(db, rh, "2030-01-01"))!;
  assert.ok(s.contratsEchus.length > 0 && s.contratsEchus.every((e) => e.fin! <= "2030-01-01"));
});

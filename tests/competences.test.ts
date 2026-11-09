import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { cartographie, correspondances, detenteurs, lireCompetences, procheRetraite, type Personne } from "../src/lib/competences";
import { gpec } from "../src/lib/competences-db";
import type { Db } from "../src/db/connect";
import type { Session } from "../src/lib/session";

const P = (id: number, service: string, naiss: string, c: string): Personne => ({ id, nom: "N" + id, prenom: "P" + id, service, poste: "X", dateNaissance: naiss, competences: lireCompetences(c) });

test("lecture, cartographie, critiques, fragiles et recherche", () => {
  assert.deepEqual(lireCompetences("Excel| SIRH ;Excel||"), ["Excel", "SIRH"]);
  assert.deepEqual(lireCompetences(null), []);
  const p = [P(1, "RH", "1960-01-01", "Paie|Excel"), P(2, "RH", "1990-01-01", "Excel"), P(3, "IT", "1961-05-01", "Cobol|excel")];
  const c = cartographie(p, "2026-11-01", true);
  const excel = c.competences.find((x) => x.nom === "Excel")!;
  assert.equal(excel.n, 3); assert.equal(excel.services, 2);
  assert.deepEqual(c.critiques.map((x) => x.nom).sort(), ["Cobol", "Paie"]);
  assert.deepEqual(c.fragiles.map((x) => x.nom), []); // Cobol/Paie sont critiques, pas "fragiles"
  assert.equal(cartographie(p, "2026-11-01", false).competences.find((x) => x.nom === "Excel")!.retraite, 0);
  assert.deepEqual(detenteurs(p, "PAIÉ").map((x) => x.id), [1]);
  assert.deepEqual(detenteurs(p, "paie").map((x) => x.id), [1]);
  assert.deepEqual(detenteurs(p, "  ").length, 0);
  assert.deepEqual(procheRetraite(p, "2026-11-01").map((x) => x.id), [1, 3]);
});

test("mobilité interne : seuil de 50 %", () => {
  const p = [P(1, "RH", "1990-01-01", "A|B"), P(2, "RH", "1990-01-01", "A"), P(3, "RH", "1990-01-01", "C")];
  const m = correspondances(["A", "B", "D"], p);
  assert.deepEqual(m.map((x) => x.personne.id), [1]);
  assert.deepEqual(m[0].manquantes, ["D"]);
  assert.deepEqual(correspondances([], p), []);
});

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  return db;
}
async function session(db: Db, role: string): Promise<Session> {
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, role));
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role } as unknown as Session;
}

test("GPEC : portée par rôle, retraite et mobilité réservées aux RH", async () => {
  const db = await base();
  const rh = await session(db, "RH_ADMIN"), mg = await session(db, "MANAGER");
  const g = await gpec(db, rh, "2026-11-01"), m = await gpec(db, mg, "2026-11-01");
  assert.ok(g.personnes >= 90 && g.competences.length > 5);
  assert.ok(m.personnes < g.personnes);
  assert.deepEqual(m.retraite, []);
  assert.ok(m.offres.every((o) => o.internes.length === 0));
  assert.ok(g.retraite.every((x) => x.dateNaissance <= "1966-11-01"));
});

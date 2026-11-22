import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { lireDefinition, parametresSaisis, partageService } from "../src/lib/reporting";
import { creerRapport, executer, lireRapport, mesRapports, valeursFiltres } from "../src/lib/reporting-db";
import type { Db } from "../src/db/connect";

test("filtre personnes, dates saisies seulement, partage aux managers d'un service", () => {
  const d = lireDefinition(new URLSearchParams("c=nom&f_personnes=1001,1002,abc,1001&f_recherche=Meyer"));
  assert.equal(d.filtres.personnes, "1001,1002"); assert.equal(d.filtres.recherche, "Meyer");
  assert.deepEqual(parametresSaisis(new URLSearchParams("date=&debut=2026-02-01&fin=x")), { debut: "2026-02-01" });
  assert.deepEqual(partageService("RH:managers"), { service: "RH", managers: true }); assert.deepEqual(partageService("LOG"), { service: "LOG", managers: false });
});

test("exécution avec personnes choisies et visibilité du partage « managers seulement »", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const us = await db.select().from(schema.utilisateurs);
  const A = (u: (typeof us)[number]) => ({ idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: u.role as "RH_ADMIN" });
  const rhU = us.find((u) => u.role === "RH_ADMIN")!, rh = A(rhU);
  const p = { date: "2026-11-20", debut: "2026-01-01", fin: "2026-11-20" };
  const r = await executer(db, rh, { colonnes: ["matricule", "nom"], filtres: { personnes: "1001,1003" }, population: "a_date" }, p);
  assert.deepEqual(r.lignes.map((l) => l.matricule).sort(), [1001, 1003]);
  assert.ok((await valeursFiltres(db, rh)).personnes.length > 80);
  // Un manager et un collaborateur… du même service que le manager
  const mgU = us.find((u) => u.role === "MANAGER")!;
  const [mc] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, mgU.idCollaborateur!));
  const c = await creerRapport(db, rh, { titre: "Managers", definition: { colonnes: ["nom"], filtres: {}, population: "a_date" }, partageUtilisateurs: [], partageServices: [`${mc.codeService}:managers`, "INVALIDE:x"] });
  assert.ok(c.ok); const id = c.ok ? c.id : 0;
  const [rap] = await db.select().from(schema.rapports).where(eq(schema.rapports.id, id)); assert.deepEqual(rap.partageServices, [`${mc.codeService}:managers`]);
  assert.ok(await lireRapport(db, A(mgU), id), "manager du service : visible");
  assert.equal((await mesRapports(db, A(mgU))).partages.length, 1);
  // Un RH du même service ne le voit pas (partage réservé aux managers)
  const rh2 = { ...rh, idUtilisateur: rh.idUtilisateur + 10000, idCollaborateur: mc.idCollaborateur };
  assert.equal(await lireRapport(db, rh2, id), null);
});

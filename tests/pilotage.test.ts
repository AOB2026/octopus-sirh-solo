import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { calculerPilotage, derniersMois, presentLe, sortieEffective, type Fiche } from "../src/lib/pilotage";
import { annulerSortie, declarerSortie, exportPilotageCsv, tableauDirection } from "../src/lib/pilotage-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const REF = "2026-11-08";
const f = (o: Partial<Fiche>): Fiche => ({ id: 1, codeService: "RH", typeContrat: "CDI", dateEmbauche: "2020-01-01", dateNaissance: "1990-01-01", dateSortie: null, dateFinContrat: null, statut: "en_poste", salaireBrut: 3000, tauxTemps: 1, ...o });

test("sortie effective : déclarée, ou fin de contrat à échéance dépassée", () => {
  assert.equal(sortieEffective(f({ dateSortie: "2026-03-01" }), REF), "2026-03-01");
  assert.equal(sortieEffective(f({ typeContrat: "CDD", dateFinContrat: "2026-06-30" }), REF), "2026-06-30");
  assert.equal(sortieEffective(f({ typeContrat: "CDD", dateFinContrat: "2027-06-30" }), REF), null);
  assert.equal(sortieEffective(f({}), REF), null);
  assert.equal(presentLe(f({ typeContrat: "CDD", dateFinContrat: "2026-06-30" }), "2026-06-30", REF), false);
});

test("12 mois se terminant au mois de référence", () => {
  const m = derniersMois(REF);
  assert.equal(m.length, 12);
  assert.deepEqual(m[0], { annee: 2025, mois: 12 });
  assert.deepEqual(m[11], { annee: 2026, mois: 11 });
});

test("indicateurs : effectif, entrées, sorties, turnover, masse salariale", () => {
  const fiches = [f({ id: 1 }), f({ id: 2, dateEmbauche: "2026-05-04" }), f({ id: 3, dateSortie: "2026-08-31", statut: "sorti" }), f({ id: 4, tauxTemps: 0.5, salaireBrut: 4000 })];
  const p = calculerPilotage(fiches, [], REF, 40);
  assert.equal(p.effectif, 3);
  assert.equal(p.entrees12, 1);
  assert.equal(p.sorties12, 1);
  assert.equal(p.masseBrute, 3000 + 3000 + 2000);
  assert.equal(p.coutEmployeur, Math.round(8000 * 1.4));
  assert.ok(p.turnover > 0);
  assert.equal(p.serie.at(-1)!.effectif, 3);
  assert.equal(p.serie.find((x) => x.cle === "2026-07")!.effectif, 4);
  assert.equal(p.serie.find((x) => x.cle === "2026-08")!.effectif, 3);
});

test("absentéisme : maladie comptée, congés payés exclus", () => {
  const fiches = [f({ id: 1 })];
  const p = calculerPilotage(fiches, [{ idCollaborateur: 1, type: "Maladie", dateDebut: "2026-10-05", dateFin: "2026-10-09" }, { idCollaborateur: 1, type: "CP", dateDebut: "2026-10-12", dateFin: "2026-10-16" }], REF);
  assert.equal(p.joursAbsence, 5);
  assert.ok(p.absenteisme > 0 && p.absenteisme < 5);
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

test("tableau de bord : réservé aux RH, calcul sur les 100 collaborateurs", async () => {
  const db = await base();
  assert.equal(await tableauDirection(db, await acteur(db, "MANAGER"), REF), null);
  assert.equal(await tableauDirection(db, await acteur(db, "COLLABORATEUR"), REF), null);
  const p = await tableauDirection(db, await acteur(db, "RH_ADMIN"), REF);
  assert.ok(p && p.effectif > 0 && p.effectif <= 100 && p.masseBrute > 0);
  assert.equal(p.serie.length, 12);
});

test("sortie : déclaration, droits, validations, annulation, audit", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN"), mgr = await acteur(db, "MANAGER");
  const [c] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.statut, "en_poste")).limit(1);
  const avant = (await tableauDirection(db, rh, REF))!;
  assert.equal((await declarerSortie(db, mgr, c.idCollaborateur, "2026-10-31", "Démission", REF)).ok, false);
  assert.equal((await declarerSortie(db, rh, c.idCollaborateur, "pas-une-date", "Démission", REF)).ok, false);
  assert.equal((await declarerSortie(db, rh, c.idCollaborateur, "2026-10-31", "Inventé", REF)).ok, false);
  assert.equal((await declarerSortie(db, rh, c.idCollaborateur, "1900-01-01", "Démission", REF)).ok, false);
  assert.equal((await declarerSortie(db, rh, c.idCollaborateur, "2026-10-31", "Démission", REF)).ok, true);
  assert.equal((await declarerSortie(db, rh, c.idCollaborateur, "2026-10-31", "Démission", REF)).ok, false);
  const apres = (await tableauDirection(db, rh, REF))!;
  assert.equal(apres.effectif, avant.effectif - 1);
  assert.equal(apres.sorties12, avant.sorties12 + 1);
  assert.equal((await annulerSortie(db, mgr, c.idCollaborateur)).ok, false);
  assert.equal((await annulerSortie(db, rh, c.idCollaborateur)).ok, true);
  assert.equal((await tableauDirection(db, rh, REF))!.effectif, avant.effectif);
  const j = await db.select().from(schema.journalAudit);
  assert.ok(j.some((x) => x.action === "sortie_declaree") && j.some((x) => x.action === "sortie_annulee"));
});

test("export CSV : RH seulement, entêtes et audit", async () => {
  const db = await base();
  assert.equal(await exportPilotageCsv(db, await acteur(db, "MANAGER"), REF), null);
  const csv = (await exportPilotageCsv(db, await acteur(db, "RH_ADMIN"), REF))!;
  assert.ok(csv.startsWith("﻿mois;effectif;entrees;sorties"));
  assert.ok(csv.includes("service;effectif;masse_brute_mensuelle"));
});

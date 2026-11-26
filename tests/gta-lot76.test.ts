import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerAffectationsInitiales, assurerCyclesDefaut } from "../src/lib/cycles-db";
import { assurerReglesDefaut, assurerReglesGta } from "../src/lib/regles-paie-db";
import { badgerVirtuel, badgesDuJour, minutesTravaillees, prochainSens } from "../src/lib/badgeuse-db";
import { genererBadgeagesAnnee, profilBadgeage, PROFILS_BADGEAGE } from "../src/lib/gta-demo";
import { validerGtaVersPaie } from "../src/lib/gta-vers-paie-db";

test("badgeuse : sens alterné, temps travaillé avec entrée en cours", () => {
  const b = [{ heure: "08:30", sens: "E" as const, origine: "virtuel" }, { heure: "12:00", sens: "S" as const, origine: "virtuel" }, { heure: "13:00", sens: "E" as const, origine: "virtuel" }];
  assert.equal(prochainSens([]), "E"); assert.equal(prochainSens(b), "S"); assert.equal(prochainSens(b.slice(0, 2)), "E");
  assert.equal(minutesTravaillees(b, "15:30"), 210 + 150);
  assert.equal(minutesTravaillees(b), 210, "sans heure courante, l'entrée ouverte ne compte pas");
  const profils = new Set(Array.from({ length: 120 }, (_, i) => profilBadgeage(1000 + i)));
  assert.equal(profils.size, PROFILS_BADGEAGE.length, "tous les profils sont représentés");
});

test("en base : badgeuse virtuelle, badgeages de l'année, GTA validée et envoyée en paie d'un clic", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerCyclesDefaut(db); await assurerAffectationsInitiales(db); await assurerReglesDefaut(db); await assurerReglesGta(db);
  const u = async (id: number): Promise<Acteur> => { const [x] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, id)); return { idUtilisateur: x.id, idCollaborateur: id, role: x.role as Acteur["role"] }; };
  const rh = await u(1012), col = await u(1004);

  // badgeuse virtuelle
  const e = await badgerVirtuel(db, col, "2026-03-16", "08:58"); assert.ok(e.ok && e.sens === "E");
  assert.equal((await badgerVirtuel(db, col, "2026-03-16", "08:58")).ok, false, "pas deux badgeages à la même minute");
  const s = await badgerVirtuel(db, col, "2026-03-16", "12:01"); assert.ok(s.ok && s.sens === "S");
  const jour = await badgesDuJour(db, 1004, "2026-03-16");
  assert.deepEqual(jour.map((x) => [x.heure, x.sens, x.origine]), [["08:58", "E", "virtuel"], ["12:01", "S", "virtuel"]]);
  assert.equal((await badgerVirtuel(db, { ...col, idCollaborateur: null }, "2026-03-16", "13:00")).ok, false);

  // badgeages de l'année (date de référence : 15 mars 2026)
  const n = await genererBadgeagesAnnee(db, "2026-03-15");
  assert.ok(n > 5000, `${n} badgeages`);
  assert.equal(await genererBadgeagesAnnee(db, "2026-03-15"), 0, "une seule fois");
  const apres = await db.select().from(schema.gtaBadgeages).where(and(eq(schema.gtaBadgeages.idCollaborateur, 1004), eq(schema.gtaBadgeages.date, "2026-03-16")));
  assert.equal(apres.length, 2, "aucun badgeage après la date de référence, journées existantes intactes");
  const origines = new Set((await db.select({ o: schema.gtaBadgeages.origine }).from(schema.gtaBadgeages)).map((x) => x.o));
  assert.ok(origines.has("mobile") && origines.has("badgeuse"));

  // GTA de février validée et envoyée en paie d'un clic
  assert.equal((await validerGtaVersPaie(db, col, 2026, 2, "2026-03-15")).ok, false, "réservé à la RH");
  assert.equal((await validerGtaVersPaie(db, rh, 2026, 3, "2026-03-15")).ok, false, "mois non terminé");
  const r = await validerGtaVersPaie(db, rh, 2026, 2, "2026-03-15");
  assert.ok(r.ok, r.ok ? "" : r.erreur);
  if (r.ok) { assert.ok(r.journeesValidees > 500 && r.cloturee && r.periodeOuverte && r.importes > 20, JSON.stringify({ ...r, rejetes: r.rejetes.length })); }
  const [g] = await db.select().from(schema.gtaPeriodes).where(and(eq(schema.gtaPeriodes.annee, 2026), eq(schema.gtaPeriodes.mois, 2)));
  assert.equal(g.statut, "cloturee"); assert.ok(g.exporteLe);
  const [pp] = await db.select().from(schema.paiePeriodes).where(and(eq(schema.paiePeriodes.annee, 2026), eq(schema.paiePeriodes.mois, 2)));
  assert.equal(pp.moteur, "complet"); assert.equal(pp.statut, "en_cours");
  const j = await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "gta_validee_paie"));
  assert.equal(j.length, 1);
});

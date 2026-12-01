import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { assurerBadgeusesDemo, creerBadgeuse, listerBadgeuses, lireBadgeuse } from "../src/lib/badgeuses-db";
import { ETABLISSEMENTS } from "../src/lib/organisation";

const RH: Acteur = { idUtilisateur: 1, idCollaborateur: null, role: "RH_ADMIN" };
const MANAGER: Acteur = { idUtilisateur: 2, idCollaborateur: 1020, role: "MANAGER" };
const SALARIE: Acteur = { idUtilisateur: 3, idCollaborateur: 1056, role: "COLLABORATEUR" };

// Lot 83 : gestion des badgeuses — 6 badgeuses actives, 2 par site opérationnel, aucune au siège, contrôles de création et droits.
test("Lot 83 : badgeuses de démonstration, filtre par établissement, contrôles et habilitations", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await db.insert(schema.utilisateurs).values({ email: "rh@test.local", motDePasseHash: "x", role: "RH_ADMIN" });
  assert.equal(await assurerBadgeusesDemo(db, "2026-12-01"), 6);
  assert.equal(await assurerBadgeusesDemo(db, "2026-12-01"), 0, "idempotent : rien n'est recréé");

  const tout = (await listerBadgeuses(db, RH))!;
  assert.deepEqual(tout.sites.map((s) => s.libelle), [...ETABLISSEMENTS], "le référentiel reprend la liste unique des établissements");
  assert.equal(tout.lignes.length, 6, "6 badgeuses affichées avec le filtre Tous");
  assert.ok(tout.lignes.every((b) => b.statut === "ACTIVE"), "les 6 badgeuses sont actives");
  assert.deepEqual(tout.indicateurs, { total: 6, actives: 6, inactives: 0, sitesEquipes: 3, sitesSans: 1 });
  assert.ok(tout.lignes.every((b) => b.derniereSynchronisation && b.derniereSynchronisation.toISOString().startsWith("2026-12-01T0")), "synchronisation fictive le jour de référence, tôt le matin");

  const id = (l: string) => tout.sites.find((s) => s.libelle === l)!.id;
  const filtre = async (l: string) => (await listerBadgeuses(db, RH, { etablissementId: id(l) }))!;
  assert.deepEqual((await filtre("Entrepôt de Gonesse")).lignes.map((b) => b.nom), ["GON-BAD-01", "GON-BAD-02"]);
  assert.deepEqual((await filtre("Magasin de Montreuil")).lignes.map((b) => b.nom), ["MON-BAD-01", "MON-BAD-02"]);
  assert.deepEqual((await filtre("Magasin de Vélizy")).lignes.map((b) => b.nom), ["VEL-BAD-01", "VEL-BAD-02"]);
  const siege = await filtre("Siège (Paris 8e)");
  assert.equal(siege.lignes.length, 0, "aucune badgeuse au siège");
  assert.equal(siege.site!.badgeage, false);
  assert.equal(siege.indicateurs.total, 6, "les indicateurs portent toujours sur toutes les badgeuses enregistrées");
  assert.ok((await filtre("Magasin de Vélizy")).lignes.every((b) => b.etablissementId === id("Magasin de Vélizy")), "le filtre utilise le rattachement réel");

  // Contrôles de création
  const r3 = await creerBadgeuse(db, RH, { nom: "GON-BAD-03", etablissementId: id("Entrepôt de Gonesse") });
  assert.ok(!r3.ok && /2 au plus par site/.test(r3.erreur), "pas de troisième badgeuse sur un site");
  const rs = await creerBadgeuse(db, RH, { nom: "SIE-BAD-01", etablissementId: id("Siège (Paris 8e)") });
  assert.ok(!rs.ok && /exclusivement cadre/.test(rs.erreur), "aucune badgeuse au siège");
  const rd = await creerBadgeuse(db, RH, { nom: "gon-bad-01", etablissementId: id("Magasin de Vélizy") });
  assert.ok(!rd.ok && /unique/.test(rd.erreur), "nom unique, sans tenir compte des majuscules");
  const rv = await creerBadgeuse(db, RH, { nom: "  ", etablissementId: id("Magasin de Vélizy") });
  assert.ok(!rv.ok && /obligatoire/.test(rv.erreur), "nom obligatoire");
  const re = await creerBadgeuse(db, RH, { nom: "VEL-BAD-03", etablissementId: 0 });
  assert.ok(!re.ok && /obligatoire/.test(re.erreur), "établissement obligatoire");
  await assert.rejects(db.insert(schema.badgeuses).values({ nom: "TEST-STATUT", etablissementId: id("Magasin de Vélizy"), statut: "EN_PANNE" }), "statut limité à ACTIVE ou INACTIVE (contrainte en base)");
  await assert.rejects(db.insert(schema.badgeuses).values({ nom: "TEST-FK", etablissementId: 9999 }), "clé étrangère vers le référentiel");

  // Habilitations
  assert.equal(await listerBadgeuses(db, MANAGER), null);
  assert.equal(await listerBadgeuses(db, SALARIE), null);
  assert.equal(await lireBadgeuse(db, MANAGER, tout.lignes[0].id), null);
  const rm = await creerBadgeuse(db, MANAGER, { nom: "MON-BAD-03", etablissementId: id("Magasin de Montreuil") });
  assert.ok(!rm.ok && /Réservé/.test(rm.erreur));

  // Ajout possible quand un site a une place libre (après retrait d'une badgeuse de test) : le compteur suit le nombre réel
  await db.delete(schema.badgeuses).where((await import("drizzle-orm")).eq(schema.badgeuses.nom, "VEL-BAD-02"));
  const ok = await creerBadgeuse(db, RH, { nom: "vel-bad-03", etablissementId: id("Magasin de Vélizy") });
  assert.ok(ok.ok);
  const apres = (await listerBadgeuses(db, RH))!;
  assert.equal(apres.indicateurs.total, 6);
  assert.ok(apres.lignes.some((b) => b.nom === "VEL-BAD-03"), "nom enregistré en majuscules");
  const fiche = await lireBadgeuse(db, RH, apres.lignes[0].id);
  assert.equal(fiche!.etablissement, "Entrepôt de Gonesse");
});

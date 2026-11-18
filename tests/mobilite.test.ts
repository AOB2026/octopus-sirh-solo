import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq, isNull, like } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { simuler, indicateursRse, plafondAnnuelExonere, haversine, PRIX_REPLI } from "../src/lib/mobilite";
import { soumettreChoix, deciderChoix, choixAValider, etatMobilite, actualiserPrimesCarburant, prixCarburant, premierDuMoisSuivant, tableauRse } from "../src/lib/mobilite-db";
import type { Db } from "../src/db/connect";

process.env.MOBILITE_HORS_LIGNE = "1";
const P = { gazole: 2, sp95e10: 2, date: "2026-11-19", source: "test" };

test("calcul : Navigo 50 %, carburant plafonné, vélo et marche avec prime verte, plafonds 2026/2027", () => {
  assert.equal(simuler({ mode: "transports_commun", distanceKm: 10 }, P, "2026-11-19").total, 45.4);
  assert.equal(simuler({ mode: "transports_commun", distanceKm: 10, zones: "4-5" }, P, "2026-11-19").total, 42.2);
  // 20 km × 2 × 18 j = 720 km ; 6,5 L/100 → 46,8 L × 2 € = 93,60 € ; 50 % = 46,80 €
  const v = simuler({ mode: "voiture", distanceKm: 20 }, P, "2026-11-19");
  assert.equal(v.frais, 93.6); assert.equal(v.total, 46.8);
  const loin = simuler({ mode: "voiture", distanceKm: 80 }, P, "2027-01-15");
  assert.equal(loin.total, 25, "droit commun 2027 : 300 €/an de carburant, soit 25 €/mois");
  assert.equal(simuler({ mode: "velo", distanceKm: 5 }, P, "2026-11-19").total, 45);
  assert.equal(simuler({ mode: "marche", distanceKm: 1 }, P, "2026-11-19").total, 30);
  assert.ok(simuler({ mode: "marche", distanceKm: 1 }, P, "2026-11-19").lignes.every((l) => l.nature === "gain_soumis"));
  assert.equal(simuler({ mode: "velo_electrique", distanceKm: 8, prixVeloAnnuel: 600 }, P, "2026-11-19").total, 70);
  assert.equal(plafondAnnuelExonere("2026-12-31").global, 1000); assert.equal(plafondAnnuelExonere("2027-01-01").carburant, 300);
  assert.ok(Math.abs(haversine({ lat: 48.8566, lon: 2.3522 }, { lat: 48.7838, lon: 2.192 }) - 14) < 2);
  const r = indicateursRse([{ mode: "voiture", distanceKm: 10 }, { mode: "velo", distanceKm: 10 }]);
  assert.equal(r.partDouce, 50); assert.ok(r.co2EviteTonnes > 0);
});

test("parcours : choix du salarié, validation par le N+1, application en paie, actualisation carburant", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  assert.deepEqual((await prixCarburant(db)).gazole, PRIX_REPLI.gazole);
  const [c] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, 1004));
  const [uSal] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, 1004));
  const [uMgr] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, c.idManager!));
  const sal = { idUtilisateur: uSal.id, idCollaborateur: 1004, role: "COLLABORATEUR" as const };
  const mgr = { idUtilisateur: uMgr.id, idCollaborateur: c.idManager, role: uMgr.role as "MANAGER" };
  const autreMgr = (await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "MANAGER"))).find((u) => u.idCollaborateur !== c.idManager)!;
  const REF = "2026-11-19";
  assert.equal((await soumettreChoix(db, sal, { mode: "fusée", distanceKm: 5, sourceDistance: "saisie" }, REF)).ok, false);
  const r = await soumettreChoix(db, sal, { mode: "voiture", distanceKm: 20, carburant: "gazole", sourceDistance: "saisie" }, REF);
  assert.ok(r.ok);
  assert.equal((await choixAValider(db, { idUtilisateur: autreMgr.id, idCollaborateur: autreMgr.idCollaborateur, role: "MANAGER" })).length, 0);
  assert.equal((await choixAValider(db, mgr)).length, 1);
  assert.equal((await deciderChoix(db, sal, r.ok ? r.id : 0, "valide", "", REF)).ok, false);
  assert.ok((await deciderChoix(db, mgr, r.ok ? r.id : 0, "valide", "", REF)).ok);
  const e = await etatMobilite(db, 1004);
  assert.equal(e.valide?.dateEffet, "2026-12-01"); assert.equal(premierDuMoisSuivant("2026-12-15"), "2027-01-01");
  const els = await db.select().from(schema.paieElements).where(and(eq(schema.paieElements.idCollaborateur, 1004), like(schema.paieElements.libelle, "Mobilité : %"), isNull(schema.paieElements.dateFin)));
  assert.equal(els.length, 1); assert.equal(Number(els[0].valeur), 42.12, "20 km × 2 × 18 j × 6,5 L/100 = 46,8 L à 1,80 € = 84,24 € de frais, 50 %");
  // passage au vélo : l'élément carburant est clôturé, prime verte et FMD créés, abonnement remis à 0
  const r2 = await soumettreChoix(db, sal, { mode: "velo", distanceKm: 6, sourceDistance: "saisie" }, REF);
  assert.ok(r2.ok && (await deciderChoix(db, mgr, r2.id, "valide", "", REF)).ok);
  const actifs = await db.select().from(schema.paieElements).where(and(eq(schema.paieElements.idCollaborateur, 1004), like(schema.paieElements.libelle, "Mobilité : %")));
  assert.equal(actifs.filter((x) => x.dateFin === null || x.dateFin >= "2026-12-01").length, 2);
  assert.equal((await etatMobilite(db, 1004)).historique.filter((x) => x.statut === "remplace").length, 1);
  // transports en commun : abonnement dans le dossier de paie
  const r3 = await soumettreChoix(db, sal, { mode: "transports_commun", distanceKm: 6, zones: "toutes", sourceDistance: "saisie" }, REF);
  assert.ok(r3.ok && (await deciderChoix(db, mgr, r3.id, "refuse", "", REF)).ok === false);
  assert.ok((await deciderChoix(db, mgr, r3.id, "valide", "", REF)).ok);
  const [pd] = await db.select().from(schema.paieDossiers).where(eq(schema.paieDossiers.idCollaborateur, 1004));
  assert.equal(Number(pd.abonnementTransport), 90.8);
  // actualisation carburant (RH) sur un autre salarié en voiture
  const [rhU] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "RH_ADMIN"));
  const rh = { idUtilisateur: rhU.id, idCollaborateur: rhU.idCollaborateur, role: "RH_ADMIN" as const };
  assert.equal((await actualiserPrimesCarburant(db, sal, REF)).ok, false);
  const a = await actualiserPrimesCarburant(db, rh, REF); assert.ok(a.ok && a.modifies === 0);
  const t = await tableauRse(db, rh); assert.equal(t?.total, 1); assert.equal(t?.parMode.transports_commun, 1);
});

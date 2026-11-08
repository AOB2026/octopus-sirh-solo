import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, and, isNotNull } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { manques, niveauPerformance, nomCase, objectifEnRetard, validerCampagne, validerObjectif } from "../src/lib/performance";
import {
  cloturerCampagne, creerCampagne, creerObjectif, definirPotentiel, entretiensATraiter, getEntretien, historiqueEntretiens, listerCampagnes, listerEntretiens, listerObjectifs,
  majObjectif, matrice9Box, ouvrirCampagne, rouvrirEntretien, saisirEntretien, signerEntretien, type Acteur,
} from "../src/lib/performance-db";
import { chargerDemoPerformance } from "../src/lib/demo/performance";
import type { Db } from "../src/db/connect";

const REF = "2026-11-08";
const camp = { intitule: "Entretiens annuels 2026", typeEntretien: "annuel", annee: 2026, dateDebut: "2026-10-01", dateFin: "2026-12-31", services: "" };
const complet = { dateEntretien: "2026-11-05", noteGlobale: 3, bilanPeriode: "Bon bilan", evaluationCompetences: "Solide", souhaitsEvolution: "Mobilité", besoinsFormation: "Excel", syntheseManager: "Très bien" };

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  return db;
}
async function acteur(db: Db, idCollab: number): Promise<Acteur> {
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, idCollab));
  return { idUtilisateur: u.id, idCollaborateur: idCollab, role: u.role as Acteur["role"] };
}
async function rh(db: Db): Promise<Acteur> {
  const [u] = await db.select().from(schema.utilisateurs).where(and(eq(schema.utilisateurs.role, "RH_ADMIN"), isNotNull(schema.utilisateurs.idCollaborateur)));
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: "RH_ADMIN" };
}
/** Campagne ouverte + un entretien : collaborateur, son manager. */
async function scenario() {
  const db = await base(); const admin = await rh(db);
  const c = await creerCampagne(db, admin, camp); assert.ok(c.ok);
  const o = await ouvrirCampagne(db, admin, c.id); assert.ok(o.ok);
  const [e] = (await listerEntretiens(db, admin, { idCampagne: c.id })).filter((x) => x.e.idCollaborateur !== admin.idCollaborateur && x.e.idManager !== admin.idCollaborateur);
  return { db, admin, idCampagne: c.id, e: e.e, mgr: await acteur(db, e.e.idManager), lui: await acteur(db, e.e.idCollaborateur), crees: o.crees };
}

test("règles pures : validations, 9-box, objectifs en retard", () => {
  assert.ok(validerCampagne({ ...camp, dateFin: "2026-09-01" })); assert.equal(validerCampagne(camp), null);
  assert.deepEqual(manques({ ...complet, syntheseManager: "", noteGlobale: null }).sort(), ["« Synthèse du manager »", "la note globale"].sort());
  assert.deepEqual(manques(complet), []);
  assert.ok(validerObjectif({ intitule: "x", echeance: "2027-01-01" }, REF)); assert.ok(validerObjectif({ intitule: "Objectif", echeance: "2026-01-01" }, REF));
  assert.equal(objectifEnRetard({ statut: "en_cours", echeance: "2026-11-01" }, REF), true); assert.equal(objectifEnRetard({ statut: "atteint", echeance: "2026-11-01" }, REF), false);
  assert.equal(niveauPerformance(1), 1); assert.equal(niveauPerformance(2), 1); assert.equal(niveauPerformance(3), 2); assert.equal(niveauPerformance(4), 3);
  assert.equal(nomCase(3, 3), "Star"); assert.equal(nomCase(1, 1), "À accompagner");
});

test("campagne : réservée aux RH, ouverture unique, un entretien par collaborateur avec manager", async () => {
  const db = await base(); const admin = await rh(db);
  assert.equal((await creerCampagne(db, await acteur(db, 1001), camp)).ok, false);
  const c = await creerCampagne(db, admin, camp); assert.ok(c.ok);
  const o = await ouvrirCampagne(db, admin, c.id); assert.ok(o.ok); assert.ok(o.crees > 50);
  assert.equal((await ouvrirCampagne(db, admin, c.id)).ok, false);
  const l = await listerCampagnes(db, admin); assert.equal(l[0].total, o.crees);
  const ids = (await listerEntretiens(db, admin, { idCampagne: c.id })).map((x) => x.e.idCollaborateur);
  assert.equal(new Set(ids).size, ids.length);
  // service inexistant : aucune personne concernée
  const vide = await creerCampagne(db, admin, { ...camp, services: "XXX" }); assert.ok(vide.ok);
  assert.equal((await ouvrirCampagne(db, admin, vide.id)).ok, false);
  assert.equal((await cloturerCampagne(db, admin, vide.id)).ok, false); // brouillon
});

test("workflow : brouillon → soumis par le manager → signé par le collaborateur ; confidentialité avant soumission", async () => {
  const { db, admin, e, mgr, lui } = await scenario();
  // le collaborateur ne voit pas le brouillon du manager
  assert.equal((await saisirEntretien(db, lui, e.id, complet, false, REF)).ok, false);
  assert.equal((await saisirEntretien(db, admin, e.id, complet, false, REF)).ok, false); // les RH ne conduisent pas
  assert.equal((await saisirEntretien(db, mgr, e.id, { ...complet, syntheseManager: "Brouillon confidentiel" }, false, REF)).ok, true);
  const vueLui = (await getEntretien(db, lui, e.id))!;
  assert.equal(vueLui.masque, true); assert.equal(vueLui.e.syntheseManager, null); assert.equal(vueLui.e.noteGlobale, null);
  assert.equal((await getEntretien(db, mgr, e.id))!.e.syntheseManager, "Brouillon confidentiel");
  // un tiers n'y a pas accès
  const tiers = (await db.select().from(schema.collaborateurs)).find((c) => c.idCollaborateur !== e.idCollaborateur && c.idCollaborateur !== e.idManager && c.profilAcces === "COLLABORATEUR")!;
  assert.equal(await getEntretien(db, await acteur(db, tiers.idCollaborateur), e.id), null);
  // soumission : champs obligatoires, date future refusée, note hors bornes
  assert.equal((await saisirEntretien(db, mgr, e.id, { ...complet, syntheseManager: "" }, true, REF)).ok, false);
  assert.equal((await saisirEntretien(db, mgr, e.id, { ...complet, dateEntretien: "2026-12-01" }, true, REF)).ok, false);
  assert.equal((await saisirEntretien(db, mgr, e.id, { ...complet, noteGlobale: 5 }, true, REF)).ok, false);
  assert.equal((await signerEntretien(db, lui, e.id, "")).ok, false); // pas encore soumis
  assert.equal((await saisirEntretien(db, mgr, e.id, complet, true, REF)).ok, true);
  assert.equal((await saisirEntretien(db, mgr, e.id, complet, false, REF)).ok, false); // verrouillé
  assert.equal((await getEntretien(db, lui, e.id))!.masque, false);
  assert.equal((await signerEntretien(db, mgr, e.id, "")).ok, false); // le manager ne signe pas pour lui
  assert.equal((await signerEntretien(db, lui, e.id, "D'accord")).ok, true);
  assert.equal((await signerEntretien(db, lui, e.id, "")).ok, false); // déjà signé
  assert.equal((await getEntretien(db, lui, e.id))!.e.commentaireCollaborateur, "D'accord");
  assert.equal((await historiqueEntretiens(db, lui, lui.idCollaborateur!)).length, 1);
  assert.equal((await historiqueEntretiens(db, await acteur(db, tiers.idCollaborateur), lui.idCollaborateur!)).length, 0);
  // réouverture par les RH, avec motif
  assert.equal((await rouvrirEntretien(db, mgr, e.id, "Erreur de note")).ok, false);
  assert.equal((await rouvrirEntretien(db, admin, e.id, "")).ok, false);
  assert.equal((await rouvrirEntretien(db, admin, e.id, "Erreur de note")).ok, true);
  const rouvert = (await getEntretien(db, mgr, e.id))!;
  assert.equal(rouvert.e.statut, "en_cours"); assert.equal(rouvert.e.signeLe, null); assert.equal(rouvert.modifiable, true);
});

test("à traiter : à conduire pour le manager, à signer pour le collaborateur ; campagne clôturée verrouille", async () => {
  const { db, admin, idCampagne, e, mgr, lui } = await scenario();
  assert.ok((await entretiensATraiter(db, mgr)).aConduire.some((x) => x.e.id === e.id));
  await saisirEntretien(db, mgr, e.id, complet, true, REF);
  assert.ok((await entretiensATraiter(db, lui)).aSigner.some((x) => x.e.id === e.id));
  assert.equal((await cloturerCampagne(db, admin, idCampagne)).ok, true);
  assert.equal((await signerEntretien(db, lui, e.id, "")).ok, false); // campagne clôturée
  assert.equal((await entretiensATraiter(db, lui)).aSigner.length, 0);
});

test("objectifs : droits de création, avancement, statuts", async () => {
  const { db, admin, e, mgr, lui } = await scenario();
  const o = { idCollaborateur: e.idCollaborateur, intitule: "Réduire les délais", echeance: "2027-03-31" };
  assert.equal((await creerObjectif(db, lui, o, REF)).ok, false); // on ne fixe pas ses propres objectifs
  assert.equal((await creerObjectif(db, mgr, { ...o, echeance: "2026-01-01" }, REF)).ok, false);
  const r = await creerObjectif(db, mgr, o, REF); assert.ok(r.ok);
  assert.equal((await listerObjectifs(db, lui)).length, 1);
  assert.equal((await majObjectif(db, lui, r.id, { avancement: 50, statut: "en_cours" })).ok, true);
  assert.equal((await majObjectif(db, lui, r.id, { avancement: 50, statut: "abandonne" })).ok, false);
  assert.equal((await majObjectif(db, lui, r.id, { avancement: 120, statut: "en_cours" })).ok, false);
  assert.equal((await majObjectif(db, lui, r.id, { avancement: 100, statut: "en_cours" })).ok, false);
  assert.equal((await majObjectif(db, lui, r.id, { avancement: 40, statut: "atteint" })).ok, true);
  assert.equal((await listerObjectifs(db, admin))[0].o.avancement, 100); // atteint ⇒ 100 %
  const tiers = (await db.select().from(schema.collaborateurs)).find((c) => c.idCollaborateur !== e.idCollaborateur && c.idCollaborateur !== e.idManager && c.profilAcces === "COLLABORATEUR")!;
  assert.equal((await majObjectif(db, await acteur(db, tiers.idCollaborateur), r.id, { avancement: 10, statut: "en_cours" })).ok, false);
});

test("matrice 9-box : RH et managers, potentiel défini par les RH, données de démonstration", async () => {
  const db = await base(); const admin = await rh(db);
  assert.equal((await chargerDemoPerformance(db, REF)).charge, true);
  assert.equal((await chargerDemoPerformance(db, REF)).charge, false);
  const m = (await matrice9Box(db, admin))!;
  assert.ok(m.positionnes.length > 10 && m.nonEvalues.length > 0);
  assert.ok(m.positionnes.every((p) => p.performance >= 1 && p.performance <= 3 && p.potentiel >= 1 && p.potentiel <= 3));
  const [camp26] = await db.select().from(schema.campagnes).where(eq(schema.campagnes.annee, 2026));
  assert.equal(camp26.statut, "Ouverte");
  // un manager ne voit que son équipe
  const mgrId = (await db.select().from(schema.collaborateurs)).find((c) => c.idManager !== null && c.profilAcces === "MANAGER")!.idManager!;
  const mgr = await acteur(db, mgrId);
  const mm = (await matrice9Box(db, mgr))!;
  assert.ok(mm.positionnes.length + mm.nonEvalues.length < m.positionnes.length + m.nonEvalues.length);
  assert.equal(await matrice9Box(db, await acteur(db, 1001)), null);
  const cible = m.nonEvalues[0].id;
  assert.equal((await definirPotentiel(db, mgr, cible, 2)).ok, false);
  assert.equal((await definirPotentiel(db, admin, cible, 4)).ok, false);
  assert.equal((await definirPotentiel(db, admin, cible, 3)).ok, true);
});

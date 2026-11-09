import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { categorieAction, libelleAction, resumerDetail } from "../src/lib/journal";
import { auteursJournal, exporterJournalCsv, rechercherJournal, syntheseJournal } from "../src/lib/journal-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

test("libellés, catégories et résumé de détail", () => {
  assert.equal(libelleAction("absence_validee"), "Absence validée");
  assert.equal(categorieAction("document_telecharge"), "Documents");
  assert.equal(libelleAction("action_inconnue_x"), "Action inconnue x");
  assert.equal(categorieAction("action_inconnue_x"), "Autre");
  assert.equal(resumerDetail({ type: "CP", motDePasse: "secret", hash: "x", jours: 2, vide: null }), "type : CP, jours : 2");
  assert.ok(resumerDetail({ a: "x".repeat(500) }).length <= 160);
  assert.equal(resumerDetail(null), "");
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

test("journal : réservé aux RH, filtres, pagination, synthèse, export tracé et neutralisé", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN"), mg = await acteur(db, "MANAGER");
  const avant = (await db.select().from(schema.journalAudit)).length; // l'import initial est déjà tracé
  const hier = new Date(Date.now() - 3600_000);
  await db.insert(schema.journalAudit).values([
    { idUtilisateur: rh.idUtilisateur, action: "connexion", creeLe: hier },
    { idUtilisateur: null, action: "connexion_echec", objet: "=cmd|' /C calc'!A0", creeLe: hier },
    { idUtilisateur: mg.idUtilisateur, action: "absence_validee", objet: "12", detail: { motif: "ok", motDePasse: "zzz" }, creeLe: hier },
    ...Array.from({ length: 60 }, (_, i) => ({ idUtilisateur: rh.idUtilisateur, action: "document_telecharge", objet: String(i), creeLe: new Date(Date.now() - i * 1000) })),
  ]);
  assert.equal(await rechercherJournal(db, mg, {}), null);
  assert.equal(await syntheseJournal(db, mg), null);
  assert.deepEqual(await auteursJournal(db, mg), []);
  assert.equal(await exporterJournalCsv(db, mg, {}), null);

  const tout = (await rechercherJournal(db, rh, {}))!;
  assert.equal(tout.total, avant + 63);
  assert.equal(tout.lignes.length, 50);
  assert.equal((await rechercherJournal(db, rh, { page: 2 }))!.lignes.length, avant + 63 - 50);
  assert.equal((await rechercherJournal(db, rh, { action: "connexion_echec" }))!.total, 1);
  assert.equal((await rechercherJournal(db, rh, { categorie: "Absences" }))!.total, 1);
  assert.equal((await rechercherJournal(db, rh, { categorie: "Documents" }))!.total, 60);
  assert.equal((await rechercherJournal(db, rh, { utilisateur: mg.idUtilisateur }))!.total, 1);
  assert.equal((await rechercherJournal(db, rh, { q: "calc" }))!.total, 1);
  const auj = new Date().toISOString().slice(0, 10);
  assert.equal((await rechercherJournal(db, rh, { du: "2999-01-01" }))!.total, 0);
  assert.ok((await rechercherJournal(db, rh, { du: auj, au: auj }))!.total >= 1);
  const abs = (await rechercherJournal(db, rh, { action: "absence_validee" }))!.lignes[0];
  assert.equal(abs.detail, "motif : ok");
  assert.match(abs.auteur, /\w/);

  const s = (await syntheseJournal(db, rh))!;
  assert.equal(s.echecsConnexion24h, 1);
  assert.ok(s.evenements24h >= 63 && s.topActions[0].libelle === "Document téléchargé");

  const csv = (await exporterJournalCsv(db, rh, { action: "connexion_echec" }))!;
  assert.ok(csv.startsWith("﻿date;auteur;role;categorie;action;objet;detail"));
  assert.ok(csv.includes("'=cmd"), "formule neutralisée");
  assert.equal((await rechercherJournal(db, rh, { action: "journal_export" }))!.total, 1);
});

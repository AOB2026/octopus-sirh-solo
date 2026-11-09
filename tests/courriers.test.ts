import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { MODELES_DEFAUT, extraireVariables, rendre, validerModele } from "../src/lib/courriers";
import { apercuCourrier, assurerModelesDefaut, bibliotheque, enregistrerModele, genererCourriers, getModele, listerModeles, supprimerModele } from "../src/lib/courriers-db";
import { lireDocument } from "../src/lib/adp-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const REF = "2026-11-08";
async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  await assurerModelesDefaut(db);
  return db;
}
async function acteur(db: Db, role: string): Promise<Acteur> {
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, role));
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: role as Acteur["role"] };
}

test("variables : extraction, validation, rendu", () => {
  assert.deepEqual(extraireVariables("{{prenom}} {{ poste }} {{prenom}}"), ["prenom", "poste"]);
  assert.match(validerModele({ libelle: "Test", objet: "Objet", corps: "Bonjour {{inconnue}} !!!" })!, /inconnue/);
  assert.equal(validerModele({ libelle: "Test", objet: "Objet", corps: "Bonjour {{prenom}} !!!" }), null);
  assert.ok(validerModele({ libelle: "T", objet: "Objet", corps: "Bonjour tout le monde" }));
  assert.equal(rendre("Bonjour {{prenom}} {{x}}", { prenom: "Léa" }), "Bonjour Léa ");
  for (const m of MODELES_DEFAUT) assert.equal(validerModele(m), null, m.code);
});

test("modèles par défaut : idempotent, jamais écrasés", async () => {
  const db = await base();
  assert.equal(await assurerModelesDefaut(db), 0);
  const rh = await acteur(db, "RH_ADMIN");
  const l = await listerModeles(db, rh);
  assert.equal(l.length, MODELES_DEFAUT.length);
  assert.equal((await enregistrerModele(db, rh, { id: l[0].id, libelle: "Modifié", objet: "Objet modifié", corps: "Corps modifié {{prenom}}" })).ok, true);
  await assurerModelesDefaut(db);
  assert.equal((await getModele(db, rh, l[0].id))!.libelle, "Modifié");
});

test("droits : seuls les RH gèrent les modèles et génèrent", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN"), mg = await acteur(db, "MANAGER");
  const [m] = await listerModeles(db, rh);
  assert.deepEqual(await listerModeles(db, mg), []);
  assert.equal((await enregistrerModele(db, mg, { libelle: "Perso", objet: "Objet", corps: "Corps du courrier" })).ok, false);
  assert.equal((await genererCourriers(db, mg, m.id, [mg.idCollaborateur!], {}, REF)).ok, false);
  assert.equal(await apercuCourrier(db, mg, m.id, mg.idCollaborateur!, {}, REF), null);
  assert.equal(await bibliotheque(db, mg, {}), null);
});

test("suppression : modèle système protégé, modèle perso supprimable", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN");
  const [sys] = await listerModeles(db, rh);
  assert.equal((await supprimerModele(db, rh, sys.id)).ok, false);
  const r = await enregistrerModele(db, rh, { libelle: "Perso", objet: "Objet perso", corps: "Corps du courrier {{nom}}" });
  assert.ok(r.ok);
  assert.equal((await supprimerModele(db, rh, (r as { id: number }).id)).ok, true);
});

test("génération en lot : PDF personnalisés archivés dans les dossiers, tracés", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN");
  const m = (await listerModeles(db, rh)).find((x) => x.code === "convocation_entretien")!;
  const cs = await db.select().from(schema.collaborateurs).limit(3);
  const ids = cs.map((c) => c.idCollaborateur);
  const r = await genererCourriers(db, rh, m.id, [...ids, ids[0]], { date_evenement: "2026-12-01", lieu: "Salle Azur", precision: "Apportez votre bilan." }, REF);
  assert.deepEqual(r, { ok: true, crees: 3 });
  const docs = await db.select().from(schema.documents).where(eq(schema.documents.categorie, "Courrier"));
  assert.equal(docs.length, 3);
  assert.ok(docs.every((d) => d.genere && d.typeMime === "application/pdf" && d.dateDocument === REF));
  const lu = await lireDocument(db, rh, docs[0].id);
  assert.equal(Buffer.from(lu!.contenu).subarray(0, 5).toString(), "%PDF-");
  assert.equal((await PDFDocument.load(lu!.contenu)).getPageCount(), 1);
  const j = await db.select().from(schema.journalAudit);
  assert.equal(j.filter((x) => x.action === "courrier_genere").length, 3);
  assert.equal((await genererCourriers(db, rh, m.id, [], {}, REF)).ok, false);
  assert.equal((await genererCourriers(db, rh, 99999, ids, {}, REF)).ok, false);
  assert.equal((await genererCourriers(db, rh, m.id, Array.from({ length: 201 }, (_, i) => i + 1), {}, REF)).ok, false);
});

test("aperçu et bibliothèque : filtres", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN");
  const [m] = await listerModeles(db, rh);
  const [c] = await db.select().from(schema.collaborateurs).limit(1);
  const pdf = await apercuCourrier(db, rh, m.id, c.idCollaborateur, {}, REF);
  assert.equal(Buffer.from(pdf!).subarray(0, 5).toString(), "%PDF-");
  assert.equal((await db.select().from(schema.documents)).length, 0);
  await genererCourriers(db, rh, m.id, [c.idCollaborateur], {}, REF);
  const b = (await bibliotheque(db, rh, { categorie: "Courrier" }))!;
  assert.equal(b.total, 1);
  assert.equal((await bibliotheque(db, rh, { categorie: "Contrat" }))!.total, 0);
  assert.equal((await bibliotheque(db, rh, { q: c.nom, genere: true }))!.total, 1);
  assert.equal((await bibliotheque(db, rh, { genere: false }))!.total, 0);
});

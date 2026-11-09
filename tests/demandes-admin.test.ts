import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { validerDemande, validerTraitement } from "../src/lib/demandes-admin";
import { annulerDemandeAdmin, compterDemandesATraiter, creerDemandeAdmin, fileDemandesAdmin, mesDemandesAdmin, traiterDemandeAdmin } from "../src/lib/demandes-admin-db";
import { lireDocument } from "../src/lib/adp-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const REF = "2026-11-09";
test("validations", () => {
  assert.equal(validerDemande("attestation_travail", ""), null);
  assert.ok(validerDemande("autre", "court"));
  assert.ok(validerDemande("inconnu", ""));
  assert.ok(validerDemande("attestation_travail", "x".repeat(501)));
  assert.ok(validerTraitement("refusee", "", "attestation_travail"));
  assert.equal(validerTraitement("traitee", "", "attestation_travail"), null);
  assert.ok(validerTraitement("traitee", "", "autre"));
  assert.ok(validerTraitement("bof", "ok ok", "autre"));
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

test("parcours : demande, traitement RH avec attestation générée, notification, droits", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN"), co = await acteur(db, "COLLABORATEUR"), mg = await acteur(db, "MANAGER");
  const r = await creerDemandeAdmin(db, co, { type: "attestation_travail", commentaire: "pour mon bailleur" });
  assert.ok(r.ok);
  const id = (r as { id: number }).id;
  assert.equal(await compterDemandesATraiter(db, rh), 1);
  assert.equal(await compterDemandesATraiter(db, co), 0);
  assert.equal(await fileDemandesAdmin(db, co), null);
  assert.equal((await mesDemandesAdmin(db, mg)).length, 0); // jamais celles des autres
  assert.equal((await mesDemandesAdmin(db, co)).length, 1);
  assert.equal((await traiterDemandeAdmin(db, co, id, "traitee", "", REF)).ok, false);
  assert.equal((await traiterDemandeAdmin(db, mg, id, "traitee", "", REF)).ok, false);
  assert.equal((await traiterDemandeAdmin(db, rh, id, "refusee", "", REF)).ok, false);
  assert.equal((await traiterDemandeAdmin(db, rh, id, "traitee", "", REF)).ok, true);
  const [d] = await db.select().from(schema.demandesAdmin).where(eq(schema.demandesAdmin.id, id));
  assert.equal(d.statut, "traitee");
  assert.ok(d.idDocument);
  const doc = await lireDocument(db, co, d.idDocument!); // le demandeur peut lire son attestation
  assert.equal(Buffer.from(doc!.contenu).subarray(0, 5).toString(), "%PDF-");
  assert.equal(await lireDocument(db, mg, d.idDocument!), null); // pas un autre collaborateur
  const notifs = await db.select().from(schema.notifications).where(eq(schema.notifications.idUtilisateur, co.idUtilisateur));
  assert.ok(notifs.some((n) => /traitée/.test(n.titre)));
  assert.equal((await traiterDemandeAdmin(db, rh, id, "traitee", "", REF)).ok, false); // déjà traitée
  assert.equal(await compterDemandesATraiter(db, rh), 0);
  const j = await db.select().from(schema.journalAudit);
  assert.ok(j.some((x) => x.action === "demande_admin_traitee"));
});

test("autre demande : réponse obligatoire ; refus avec motif ; annulation ; anti-spam", async () => {
  const db = await base();
  const rh = await acteur(db, "RH_ADMIN"), co = await acteur(db, "COLLABORATEUR"), mg = await acteur(db, "MANAGER");
  assert.equal((await creerDemandeAdmin(db, co, { type: "autre", commentaire: "court" })).ok, false);
  const a = await creerDemandeAdmin(db, co, { type: "autre", commentaire: "Merci de mettre à jour mon adresse." });
  const idA = (a as { id: number }).id;
  assert.equal((await traiterDemandeAdmin(db, rh, idA, "traitee", "", REF)).ok, false);
  assert.equal((await traiterDemandeAdmin(db, rh, idA, "traitee", "C'est fait, merci.", REF)).ok, true);
  const b = await creerDemandeAdmin(db, co, { type: "attestation_salaire", commentaire: "" });
  const idB = (b as { id: number }).id;
  assert.equal((await annulerDemandeAdmin(db, mg, idB)).ok, false); // pas la sienne
  assert.equal((await traiterDemandeAdmin(db, rh, idB, "refusee", "Pas possible", REF)).ok, true);
  assert.equal((await annulerDemandeAdmin(db, co, idB)).ok, false); // déjà traitée
  const c = await creerDemandeAdmin(db, co, { type: "attestation_travail", commentaire: "" });
  assert.equal((await annulerDemandeAdmin(db, co, (c as { id: number }).id)).ok, true);
  assert.equal((await creerDemandeAdmin(db, co, { type: "attestation_travail", commentaire: "" })).ok, true);
  assert.equal((await creerDemandeAdmin(db, co, { type: "attestation_travail", commentaire: "" })).ok, true);
  assert.equal((await creerDemandeAdmin(db, co, { type: "attestation_travail", commentaire: "" })).ok, false); // 2 en attente max par type
  const f = (await fileDemandesAdmin(db, rh))!;
  assert.equal(f[0].d.statut, "soumise");
  assert.ok((await db.select().from(schema.demandesAdmin).where(and(eq(schema.demandesAdmin.statut, "refusee")))).length === 1);
});

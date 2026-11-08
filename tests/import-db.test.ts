import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, count } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { verifierMotDePasse, hasherMotDePasse, signerJeton, lireJeton } from "../src/lib/password";
import type { Db } from "../src/db/connect";

const octets = new Uint8Array(readFileSync("data/collaborateurs.csv"));

async function baseVierge() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return db as unknown as Db;
}

test("import complet puis réimport : pas de doublon", async () => {
  const db = await baseVierge();
  const r1 = await importerCollaborateurs(db, octets, "collaborateurs.csv", { motDePasseInitial: "Test!1234" });
  assert.equal(r1.lignesImportees, 100);
  assert.equal(r1.crees, 100);
  assert.equal(r1.comptesCrees, 98); // 2 adresses e-mail en double : pas de second compte
  assert.ok(r1.anomalies.some((a) => /Aucun compte de connexion créé/.test(a.message)));

  const r2 = await importerCollaborateurs(db, octets, "collaborateurs.csv", { motDePasseInitial: "Test!1234" });
  assert.equal(r2.crees, 0);
  assert.equal(r2.inchanges, 100);
  assert.equal(r2.comptesCrees, 0);

  const [{ n }] = await db.select({ n: count() }).from(schema.collaborateurs);
  assert.equal(n, 100);
  const [{ u }] = await db.select({ u: count() }).from(schema.utilisateurs);
  assert.equal(u, 98);
});

test("modification détectée au réimport, mot de passe jamais en clair", async () => {
  const db = await baseVierge();
  await importerCollaborateurs(db, octets, "a.csv", { motDePasseInitial: "Test!1234" });
  const texte = Buffer.from(octets).toString("latin1").replace("MEYER;Sophie;s.meyer@entreprise.fr", "MEYER;Sophie;s.meyer@entreprise.fr");
  const modifie = Buffer.from(texte.replace("Gestionnaire paie", "Gestionnaire paie senior"), "latin1");
  const r = await importerCollaborateurs(db, new Uint8Array(modifie), "b.csv", { motDePasseInitial: "Test!1234" });
  assert.equal(r.modifies, 1);
  assert.equal(r.inchanges, 99);
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, 1001));
  assert.ok(!u.motDePasseHash.includes("Test!1234"));
  assert.ok(await verifierMotDePasse("Test!1234", u.motDePasseHash));
  assert.ok(!(await verifierMotDePasse("autre", u.motDePasseHash)));
});

test("jetons de session : falsification et expiration refusées", async () => {
  const secret = "secret-de-test";
  const j = signerJeton({ uid: 7, exp: Date.now() + 60_000 }, secret);
  assert.deepEqual(lireJeton(j, secret), { uid: 7 });
  assert.equal(lireJeton(j, "autre-secret"), null);
  const [corps, sig] = j.split(".");
  const faux = Buffer.from(JSON.stringify({ uid: 1, exp: Date.now() + 60_000 })).toString("base64url");
  assert.equal(lireJeton(`${faux}.${sig}`, secret), null);
  assert.equal(lireJeton(`${corps}.x`, secret), null);
  assert.equal(lireJeton(signerJeton({ uid: 7, exp: 1000 }, secret), secret), null);
  assert.notEqual(await hasherMotDePasse("x"), await hasherMotDePasse("x")); // sel aléatoire
});

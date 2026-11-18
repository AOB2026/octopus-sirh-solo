import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, isNotNull } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { ibanValide, bicValide, masquerIban, validerDeclaration, resumeDeclaration } from "../src/lib/declarations";
import { declarer, traiterDeclaration, mesDeclarations, fileDeclarations, annulerDeclaration, lireJustificatif } from "../src/lib/declarations-db";
import type { Db } from "../src/db/connect";

const IBAN = "FR76 3000 6000 0112 3456 7890 189";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

test("contrôles : IBAN (clé 97), BIC, champs obligatoires, justificatif", () => {
  assert.ok(ibanValide(IBAN)); assert.ok(!ibanValide("FR76 3000 6000 0112 3456 7890 188")); assert.ok(ibanValide("DE89370400440532013000"));
  assert.ok(bicValide("BNPAFRPP")); assert.ok(bicValide("bnpafrppxxx")); assert.ok(!bicValide("BNP"));
  assert.equal(masquerIban(IBAN), "FR76 **** **** 0189");
  assert.equal(validerDeclaration("rib", { iban: IBAN, bic: "BNPAFRPP", titulaire: "J N" }, false, "2026-11-19").ok, false);
  assert.ok(validerDeclaration("rib", { iban: IBAN, bic: "BNPAFRPP", titulaire: "J N" }, true, "2026-11-19").ok);
  assert.equal(validerDeclaration("adresse", { adresse: "1 rue", codePostal: "7500", ville: "Paris", dateEffet: "2026-11-01" }, false, "2026-11-19").ok, false);
  assert.equal(validerDeclaration("naissance", { prenomEnfant: "Léa", dateNaissance: "2027-01-01" }, true, "2026-11-19").ok, false);
  assert.equal(validerDeclaration("coordonnees", {}, false, "2026-11-19").ok, false);
  assert.match(resumeDeclaration("rib", { iban: "FR7630006000011234567890189", bic: "BNPAFRPP", titulaire: "J" }, false), /\*\*\*\*/);
});

test("déclarations : dépôt, validation RH avec ancienne valeur conservée, refus, annulation, droits", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const us = await db.select().from(schema.utilisateurs).where(isNotNull(schema.utilisateurs.idCollaborateur));
  const act = (u: typeof us[number]) => ({ idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: u.role as "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" });
  const sal = act(us.find((u) => u.role === "COLLABORATEUR")!), rh = act(us.find((u) => u.role === "RH_ADMIN")!), autre = act(us.filter((u) => u.role === "COLLABORATEUR")[1]);
  const J = "2026-11-19";
  const r1 = await declarer(db, sal, "rib", { iban: IBAN, bic: "BNPAFRPP", titulaire: "Jean Noël" }, { nom: "rib.pdf", contenu: PDF }, J);
  assert.ok(r1.ok);
  assert.equal((await declarer(db, sal, "rib", { iban: IBAN, bic: "BNPAFRPP", titulaire: "Jean Noël" }, { nom: "rib.pdf", contenu: PDF }, J)).ok, false, "une seule en attente par type");
  assert.equal((await declarer(db, sal, "rib", { iban: IBAN, bic: "BNPAFRPP", titulaire: "x" }, { nom: "x.exe", contenu: Buffer.from("MZ....") }, J)).ok, false);
  const id1 = r1.ok ? r1.id : 0;
  assert.equal(await lireJustificatif(db, autre, id1), null); assert.ok(await lireJustificatif(db, sal, id1));
  assert.equal((await traiterDeclaration(db, sal, id1, "appliquee", "")).ok, false);
  assert.equal(await fileDeclarations(db, sal), null);
  assert.ok((await traiterDeclaration(db, rh, id1, "appliquee", "")).ok);
  const [pd] = await db.select().from(schema.paieDossiers).where(eq(schema.paieDossiers.idCollaborateur, sal.idCollaborateur!));
  assert.equal(pd.iban, "FR7630006000011234567890189"); assert.equal(pd.bic, "BNPAFRPP");
  const [d1] = await db.select().from(schema.declarations).where(eq(schema.declarations.id, id1));
  assert.equal(d1.statut, "appliquee"); assert.ok(d1.idDocument); assert.ok(d1.ancien && "iban" in d1.ancien);
  const journal = await db.select().from(schema.journalAudit);
  assert.ok(!JSON.stringify(journal).includes("30006000011234567890189"), "IBAN jamais en clair dans le journal");
  // adresse puis naissance
  const r2 = await declarer(db, sal, "adresse", { adresse: "12 rue des Lilas", codePostal: "92140", ville: "Clamart", dateEffet: "2026-11-01" }, null, J);
  assert.ok(r2.ok && (await traiterDeclaration(db, rh, r2.id, "appliquee", "")).ok);
  const r3 = await declarer(db, sal, "naissance", { prenomEnfant: "Léa", dateNaissance: "2026-11-10" }, { nom: "acte.pdf", contenu: PDF }, J);
  assert.ok(r3.ok && (await traiterDeclaration(db, rh, r3.id, "appliquee", "")).ok);
  const [ip] = await db.select().from(schema.infosPersonnelles).where(eq(schema.infosPersonnelles.idCollaborateur, sal.idCollaborateur!));
  assert.equal(ip.ville, "Clamart"); assert.equal(ip.enfants, 1);
  // refus et annulation
  const r4 = await declarer(db, sal, "nom", { nomUsage: "Martin", motif: "mariage" }, { nom: "acte.pdf", contenu: PDF }, J);
  assert.ok(r4.ok);
  assert.equal((await traiterDeclaration(db, rh, r4.id, "refusee", "")).ok, false);
  assert.ok((await traiterDeclaration(db, rh, r4.id, "refusee", "Acte illisible")).ok);
  const r5 = await declarer(db, sal, "coordonnees", { telephone: "06 12 34 56 78" }, null, J);
  assert.ok(r5.ok); assert.equal((await annulerDeclaration(db, autre, r5.id)).ok, false); assert.ok((await annulerDeclaration(db, sal, r5.id)).ok);
  assert.equal((await mesDeclarations(db, sal)).length, 5);
});

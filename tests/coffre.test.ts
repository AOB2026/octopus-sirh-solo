import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { activerCoffre, compteParInvitation, connexionCoffre, definirMotDePasse, documentsCoffre, synchroniserCoffre, synchroniserTous, controlerMotDePasseCoffre } from "../src/lib/coffre-db";
import type { Db } from "../src/db/connect";

const PDF = Buffer.from("%PDF-1.4\n%%EOF");

test("coffre-fort : activation par e-mail personnel, mot de passe, dépôt sans doublon, accès après départ", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, 1008));
  const a = { idUtilisateur: u.id, idCollaborateur: 1008, role: "COLLABORATEUR" as const };
  assert.equal((await activerCoffre(db, a)).ok, false, "e-mail personnel requis");
  assert.equal((await activerCoffre(db, a, "j.noel@entreprise.fr")).ok, false, "pas d'adresse professionnelle");
  const r = await activerCoffre(db, a, "jean.noel@exemple.fr"); assert.ok(r.ok);
  const jeton = r.ok ? r.lien.split("/").pop()! : "";
  assert.ok(await compteParInvitation(db, jeton));
  assert.ok(controlerMotDePasseCoffre("court1", "a@b.fr")); assert.ok(controlerMotDePasseCoffre("jean.noelabc12345", "jean.noel@exemple.fr"));
  // documents : un contrat, une attestation, un bulletin, un document hors périmètre
  const ins = async (categorie: string) => (await db.insert(schema.documents).values({ idCollaborateur: 1008, categorie, nomFichier: `${categorie}.pdf`, typeMime: "application/pdf", tailleOctets: PDF.length, contenu: PDF }).returning())[0].id;
  await ins("Contrat"); await ins("Attestation"); await ins("Justificatif médical");
  await db.insert(schema.visitesMedicales).values({ idCollaborateur: 1008, dateVisite: "2026-03-10", type: "périodique" });
  assert.equal((await definirMotDePasse(db, jeton, "MotDePasse2026!", "autre")).ok, false);
  const d = await definirMotDePasse(db, jeton, "Coffre-Perso-2026", "Coffre-Perso-2026"); assert.ok(d.ok);
  assert.equal(await compteParInvitation(db, jeton), null, "lien à usage unique");
  const docs = await documentsCoffre(db, d.ok ? d.idCompte : 0);
  assert.deepEqual(docs.map((x) => x.categorie).sort(), ["attestation", "contrat", "visite"], "le justificatif médical n'est pas déposé");
  assert.equal(await synchroniserCoffre(db, 1008), 0, "pas de doublon");
  assert.equal((await connexionCoffre(db, "jean.noel@exemple.fr", "mauvais")).ok, false);
  // départ : le compte SIRH est désactivé, le document source supprimé ; le coffre reste accessible avec sa copie
  await db.update(schema.utilisateurs).set({ actif: false }).where(eq(schema.utilisateurs.id, u.id));
  await db.update(schema.collaborateurs).set({ statut: "sorti", dateSortie: "2026-11-30" }).where(eq(schema.collaborateurs.idCollaborateur, 1008));
  assert.ok((await connexionCoffre(db, "JEAN.NOEL@exemple.fr", "Coffre-Perso-2026")).ok);
  assert.equal((await documentsCoffre(db, d.ok ? d.idCompte : 0)).length, 3);
  assert.equal((await synchroniserTous(db, a)).ok, false);
});

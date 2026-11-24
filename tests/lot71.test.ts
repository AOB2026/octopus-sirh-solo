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
import { signerCharte, signatureCharte } from "../src/lib/rgpd-db";
import { aPrisConnaissance, signatureReglement, signerReglement } from "../src/lib/reglement-interieur-db";
import { imageSignature } from "../src/lib/signature-image";
import { construireArbre } from "../src/lib/organigramme";
import { genererOrganigrammePdf } from "../src/lib/organigramme-pdf";
import type { Db } from "../src/db/connect";

// Petite image PNG valide (trait de signature simulé)
const PNG = "data:image/png;base64," + Buffer.from(readFileSync("public/octopus-logo.png")).toString("base64");

test("signature manuscrite : contrôle de l'image", () => {
  assert.equal(imageSignature("data:image/png;base64,AAAA"), undefined, "trop courte");
  assert.equal(imageSignature("javascript:alert(1)"), undefined);
  assert.equal(imageSignature(PNG), PNG);
});

test("charte RGPD et règlement intérieur signés à la main : image insérée, exemplaire PDF classé", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "COLLABORATEUR")).limit(1);
  const a = { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: "COLLABORATEUR" as const };
  assert.equal((await signerCharte(db, a, { image: "data:image/png;base64,xx" }, true)).ok, false, "signature absente ou illisible");
  const r = await signerCharte(db, a, { image: PNG }, true); assert.ok(r.ok);
  const sc = await signatureCharte(db, u.idCollaborateur!); assert.equal(sc!.image, PNG);
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, sc!.idDocument!));
  assert.ok((await PDFDocument.load(doc.contenu)).getPageCount() >= 2);
  // Règlement intérieur
  assert.match((await signerReglement(db, a, undefined, true) as { erreur: string }).erreur, /Signez/);
  assert.match((await signerReglement(db, a, PNG, false) as { erreur: string }).erreur, /Lu et pris connaissance/);
  const rr = await signerReglement(db, a, PNG, true); assert.ok(rr.ok);
  assert.ok(await signatureReglement(db, u.idCollaborateur!)); assert.ok(await aPrisConnaissance(db, a), "vaut prise de connaissance");
  assert.equal((await signerReglement(db, a, PNG, true)).ok, false, "une signature par version");
  const [d2] = await db.select().from(schema.documents).where(eq(schema.documents.id, rr.ok ? rr.idDocument : 0));
  assert.match(d2.nomFichier, /reglement-interieur-.*-signe\.pdf/);
});

test("organigramme PDF : vue d'ensemble puis une page par branche", async () => {
  const l = [{ id: 1, prenom: "Ana", nom: "PDG", poste: "PDG", service: "DIR", idManager: null }, ...Array.from({ length: 6 }, (_, k) => ({ id: 10 + k, prenom: "Dir", nom: `N${k}`, poste: "Directeur", service: "DIR", idManager: 1 })),
    ...Array.from({ length: 60 }, (_, k) => ({ id: 100 + k, prenom: "Sal", nom: `S${k}`, poste: "Employé polyvalent avec un intitulé très long pour tester la coupe", service: "VENTES", idManager: 10 + (k % 3) }))];
  const r = construireArbre(l);
  const pdf = await PDFDocument.load(await genererOrganigrammePdf(r.racines, "Organigramme - Test", "Octopus", new Date("2026-11-24")));
  assert.equal(pdf.getPageCount(), 1 + 3, "vue d'ensemble + 3 branches avec équipe");
  assert.equal(Math.round(pdf.getPage(0).getWidth()), 1191, "A3 paysage");
});

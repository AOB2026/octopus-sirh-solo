import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { donneesExport } from "../src/lib/export-db";
import { genererXlsx, neutreTexte } from "../src/lib/xlsx";
import { genererPdfTableau } from "../src/lib/export-pdf";
import type { Db } from "../src/db/connect";
import type { Session } from "../src/lib/session";

const REF = "2026-11-08";
async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  return db;
}
async function session(db: Db, role: string): Promise<Session> {
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, role));
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role } as unknown as Session;
}
const entreprise = { nom: "Octopus", adresse: "1 rue X", signataire: "A", fonctionSignataire: "B" };

test("neutralisation des formules", () => {
  assert.equal(neutreTexte("=1+1"), "'=1+1");
  assert.equal(neutreTexte("@cmd"), "'@cmd");
  assert.equal(neutreTexte("Dupont"), "Dupont");
});

test("xlsx : classeur lisible, en-têtes et texte neutralisé", async () => {
  const buf = await genererXlsx("t", [{ nom: "Feuille", colonnes: [{ titre: "Nom", cle: "n" }, { titre: "Montant", cle: "m", format: "euro" }], lignes: [{ n: "=HYPERLINK(\"x\")", m: 12 }] }]);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as never);
  const ws = wb.getWorksheet("Feuille")!;
  assert.equal(ws.getRow(1).getCell(1).value, "Nom");
  assert.equal(ws.getRow(2).getCell(1).value, "'=HYPERLINK(\"x\")");
  assert.equal(ws.getRow(2).getCell(2).value, 12);
});

test("export collaborateurs : portée et salaire réservé aux RH", async () => {
  const db = await base();
  const rh = (await donneesExport(db, await session(db, "RH_ADMIN"), "collaborateurs", REF))!;
  assert.equal(rh[0].lignes.length, 100);
  assert.ok(rh[0].colonnes.some((c) => c.cle === "salaire"));
  const mg = (await donneesExport(db, await session(db, "MANAGER"), "collaborateurs", REF))!;
  assert.ok(mg[0].lignes.length < 100 && mg[0].lignes.length >= 1);
  assert.ok(!mg[0].colonnes.some((c) => c.cle === "salaire") && mg[0].lignes.every((l) => !("salaire" in l)));
  const co = (await donneesExport(db, await session(db, "COLLABORATEUR"), "collaborateurs", REF))!;
  assert.equal(co[0].lignes.length, 1);
});

test("export pilotage : refusé hors RH ; export tracé dans le journal", async () => {
  const db = await base();
  assert.equal(await donneesExport(db, await session(db, "MANAGER"), "pilotage", REF), null);
  const f = (await donneesExport(db, await session(db, "RH_ADMIN"), "pilotage", REF))!;
  assert.equal(f[0].lignes.length, 12);
  const j = await db.select().from(schema.journalAudit);
  assert.ok(j.some((x) => x.action === "export" && x.objet === "pilotage"));
});

test("export absences : maladie masquée pour un manager", async () => {
  const db = await base();
  const mg = await session(db, "MANAGER");
  const [eq1] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idManager, mg.idCollaborateur!));
  await db.insert(schema.demandesAbsence).values({ idCollaborateur: eq1.idCollaborateur, type: "Maladie", dateDebut: "2026-10-05", dateFin: "2026-10-06", jours: "2.0", statut: "validee" });
  const f = (await donneesExport(db, mg, "absences", REF))!;
  assert.ok(f[0].lignes.length >= 1 && f[0].lignes.every((l) => l.type !== "Maladie"));
});

test("pdf : document valide, plusieurs pages pour beaucoup de lignes", async () => {
  const lignes = Array.from({ length: 120 }, (_, i) => ({ n: `Nom ${i}`, v: i }));
  const pdf = await genererPdfTableau("Test", [{ nom: "F", colonnes: [{ titre: "Nom", cle: "n" }, { titre: "Valeur", cle: "v", format: "entier" }], lignes }], entreprise, REF);
  assert.equal(Buffer.from(pdf.slice(0, 5)).toString(), "%PDF-");
  assert.ok((await PDFDocument.load(pdf)).getPageCount() >= 3);
});

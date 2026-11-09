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
import { ouvrirPeriodeComplete, calculerPeriode, validerPeriodeReg } from "../src/lib/paie-reg-db";
import { creerRetenue, listerRetenues, annulerRetenue } from "../src/lib/paie-retenues-db";
import { calculerSoldeCollaborateur, genererDocumentFin, integrerSolde, OPTIONS_SOLDE_DEFAUT } from "../src/lib/paie-solde-db";
import { declarerSortie } from "../src/lib/pilotage-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const { utilisateurs, collaborateurs } = schema;
async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  return db;
}
async function acteur(db: Db, id: number): Promise<Acteur> {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.idCollaborateur, id));
  return { idUtilisateur: u.id, idCollaborateur: id, role: u.role as Acteur["role"] };
}
const idr = (r: { ok: boolean }) => (r as unknown as { id: number }).id;
const ID = 1004;

test("retenues : droits, validations, prélèvement sur le bulletin, reste dû et solde", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, ID);
  const d = { idCollaborateur: ID, type: "avance", libelle: "Avance sur salaire", creancier: "", reference: "", montantTotal: 600, mensualite: 200, dateDebut: "2026-01-01" };
  assert.equal((await creerRetenue(db, col, d)).ok, false);
  assert.match(((await creerRetenue(db, rh, { ...d, mensualite: 900 })) as { erreur: string }).erreur, /mensualité/);
  assert.match(((await creerRetenue(db, rh, { ...d, type: "saisie" })) as { erreur: string }).erreur, /créancier/);
  assert.equal((await creerRetenue(db, rh, d)).ok, true);
  assert.deepEqual(await listerRetenues(db, col), []);
  const per = await ouvrirPeriodeComplete(db, rh, 2026, 3); const id = idr(per);
  const avec = (await calculerPeriode(db, id))!.lignes.find((l) => l.c.idCollaborateur === ID)!;
  assert.equal(avec.retenues.length, 1); assert.equal(avec.retenues[0].montant, 200);
  assert.ok(avec.resultat.netLignes.some((l) => l.moment === "apres_impot" && /Avance/.test(l.libelle) && l.montant === -200));
  const v = await validerPeriodeReg(db, rh, id); assert.equal(v.ok, true, JSON.stringify(v));
  const [r] = await listerRetenues(db, rh, ID); assert.equal(r.reste, 400); assert.equal(r.statut, "actif");
  // 2 mois suivants : soldée
  for (const m of [4, 5]) { const p = idr(await ouvrirPeriodeComplete(db, rh, 2026, m)); assert.equal((await validerPeriodeReg(db, rh, p)).ok, true); }
  const [s] = await listerRetenues(db, rh, ID); assert.equal(s.reste, 0); assert.equal(s.statut, "soldee");
  const p6 = idr(await ouvrirPeriodeComplete(db, rh, 2026, 6));
  assert.equal((await calculerPeriode(db, p6))!.lignes.find((l) => l.c.idCollaborateur === ID)!.retenues.length, 0);
  // annulation
  await creerRetenue(db, rh, { ...d, libelle: "Acompte", type: "acompte", mensualite: null, montantTotal: 100 });
  const [a2] = (await listerRetenues(db, rh, ID)).filter((x) => x.statut === "actif");
  assert.equal((await annulerRetenue(db, rh, a2.id)).ok, true);
  assert.equal((await annulerRetenue(db, rh, a2.id)).ok, false);
});

test("saisie sur salaire : plafonnée à la quotité saisissable, le net reste positif", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  await creerRetenue(db, rh, { idCollaborateur: ID, type: "saisie", libelle: "Saisie - créancier X", creancier: "Cabinet X", reference: "RG 26/123", montantTotal: 50000, mensualite: 50000, dateDebut: "2026-01-01" });
  const id = idr(await ouvrirPeriodeComplete(db, rh, 2026, 3));
  const l = (await calculerPeriode(db, id))!.lignes.find((x) => x.c.idCollaborateur === ID)!;
  assert.equal(l.retenues.length, 1); assert.equal(l.retenues[0].plafonnee, true);
  assert.ok(l.resultat.totaux.netAPayer >= 651.69, `net restant ${l.resultat.totaux.netAPayer}`);
});

test("solde de tout compte : sortie requise, intégration au bulletin, documents de fin de contrat", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  assert.match(((await calculerSoldeCollaborateur(db, rh, ID, OPTIONS_SOLDE_DEFAUT)) as { erreur: string }).erreur, /sortie/);
  assert.equal((await genererDocumentFin(db, rh, ID, "certificat", "2026-03-31")).ok, false);
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, ID));
  await db.update(collaborateurs).set({ soldeCp: "10" }).where(eq(collaborateurs.idCollaborateur, ID));
  assert.equal((await declarerSortie(db, rh, ID, "2026-03-31", "Licenciement", "2026-03-15")).ok, true);
  const r = await calculerSoldeCollaborateur(db, rh, ID, { ...OPTIONS_SOLDE_DEFAUT, preavisEffectue: false, preavisMois: 1 });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.ok(r.solde.lignes.some((l) => l.code === "ICCP") && r.solde.lignes.some((l) => l.code === "PREAVIS"));
  const id = idr(await ouvrirPeriodeComplete(db, rh, 2026, 3));
  const i = await integrerSolde(db, rh, ID, id, { ...OPTIONS_SOLDE_DEFAUT, preavisEffectue: false, preavisMois: 1 });
  assert.equal(i.ok, true, JSON.stringify(i));
  const apres = (await calculerPeriode(db, id))!.lignes.find((x) => x.c.idCollaborateur === ID)!;
  assert.ok(apres.resultat.remuneration.some((x) => /Indemnité compensatrice de congés payés/.test(x.libelle)));
  // réintégration : pas de doublon
  await integrerSolde(db, rh, ID, id, { ...OPTIONS_SOLDE_DEFAUT, preavisEffectue: false, preavisMois: 1 });
  assert.equal((await calculerPeriode(db, id))!.lignes.find((x) => x.c.idCollaborateur === ID)!.variables.lignes.filter((x) => /ICCP|congés payés$/.test(x.libelle)).length, 1);
  assert.equal((await validerPeriodeReg(db, rh, id)).ok, true);
  for (const t of ["certificat", "attestation", "recu"] as const) {
    const g = await genererDocumentFin(db, rh, ID, t, "2026-03-31"); assert.equal(g.ok, true, JSON.stringify(g));
    const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, (g as unknown as { idDocument: number }).idDocument));
    assert.ok((await PDFDocument.load(doc.contenu)).getPageCount() >= 1);
  }
  const ij = await genererDocumentFin(db, rh, ID, "salaire_ijss", "2026-03-31"); assert.equal(ij.ok, true, JSON.stringify(ij));
  assert.equal(c.statut, "en_poste");
});

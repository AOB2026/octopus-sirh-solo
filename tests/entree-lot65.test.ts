import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { codeGrilleDepuisSalaire, GRILLE, ficheEnTexte, ficheEmploiDefaut } from "../src/lib/entree";
import { assurerEmplois, assurerPostesDepuisCollaborateurs, creerEmploi, creerPosition, detailEmploi, detailPoste, feuilleEmplois, feuillePositions, listerEmplois, listerPositions, postesAPourvoir } from "../src/lib/entree-db";
import type { Db } from "../src/db/connect";

test("grille interne : 10 niveaux contigus, code 10 = direction", () => {
  assert.equal(GRILLE.length, 10); assert.equal(GRILLE[9].code, 10); assert.equal(GRILLE[9].max, null);
  for (let i = 1; i < 10; i++) assert.equal(GRILLE[i].min, GRILLE[i - 1].max);
  assert.equal(codeGrilleDepuisSalaire(null), 1); assert.equal(codeGrilleDepuisSalaire(22000), 1); assert.equal(codeGrilleDepuisSalaire(40000), 7); assert.equal(codeGrilleDepuisSalaire(120000), 10);
  assert.match(ficheEnTexte(ficheEmploiDefaut("Caissier")), /Mission principale :[\s\S]*Conditions d'exercice :/);
});

test("codes emploi et positions : rattachement, création, ajout de position, mobilité, exports", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerPostesDepuisCollaborateurs(db);
  const n = await assurerEmplois(db); assert.ok(n > 5 && n < 103, `emplois créés : ${n}`); assert.equal(await assurerEmplois(db), 0);
  assert.equal((await db.select().from(schema.postes).where(eq(schema.postes.statut, "pourvu"))).every((p) => p.idEmploi), true);
  const l = await listerEmplois(db);
  assert.equal(l.reduce((s, x) => s + x.positions, 0), 103);
  assert.ok(l.some((x) => x.manager), "au moins un emploi a un emploi manager");
  assert.ok(l.every((x) => x.e.code.startsWith("EMP-")));
  const us = await db.select().from(schema.utilisateurs);
  const act = (u: typeof us[number]) => ({ idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: u.role as "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" });
  const rh = act(us.find((u) => u.role === "RH_ADMIN")!), sal = act(us.find((u) => u.role === "COLLABORATEUR")!);
  const fiche = { mission: "Accueillir et conseiller la clientèle du rayon.", activites: "- Conseil", competences: "- Écoute", conditions: "Travail le samedi" };
  assert.equal((await creerEmploi(db, sal, { intitule: "Vendeur expert", codeService: "VENTES", niveauClassification: "Employé N3", typeContrat: "CDI", dateFinPrevue: null, codeGrille: 3, idEmploiManager: null, fiche })).ok, false);
  assert.match((await creerEmploi(db, rh, { intitule: "Vendeur expert", codeService: "VENTES", niveauClassification: "Employé N3", typeContrat: "CDI", dateFinPrevue: "2027-06-30", codeGrille: 3, idEmploiManager: null, fiche }) as { erreur: string }).erreur, /CDI/);
  assert.match((await creerEmploi(db, rh, { intitule: "Vendeur expert", codeService: "VENTES", niveauClassification: "Employé N3", typeContrat: "CDI", dateFinPrevue: null, codeGrille: 11, idEmploiManager: null, fiche }) as { erreur: string }).erreur, /grille/);
  const e = await creerEmploi(db, rh, { intitule: "Vendeur expert", codeService: "VENTES", niveauClassification: "Employé N3", typeContrat: "CDI", dateFinPrevue: null, codeGrille: 3, idEmploiManager: l[0].e.id, fiche });
  assert.ok(e.ok); if (!e.ok) return;
  const cdd = await creerEmploi(db, rh, { intitule: "Renfort saisonnier", codeService: "VENTES", niveauClassification: "Employé N1", typeContrat: "CDD", dateFinPrevue: "2027-01-31", codeGrille: 1, idEmploiManager: null, fiche }, e.id);
  assert.ok(cdd.ok);
  // Position sans salarié → à pourvoir
  const avant = (await postesAPourvoir(db)).length;
  const p1 = await creerPosition(db, rh, e.id, { etablissement: "Magasin de Vélizy", idManagerPoste: 1002, typeContrat: "CDI", salaireReference: 2000, idTitulaire: null });
  assert.ok(p1.ok); assert.equal((await postesAPourvoir(db)).length, avant + 1);
  assert.ok((await postesAPourvoir(db)).some((x) => x.eCode === e.code));
  // Position avec salarié : mobilité, l'ancienne position redevient à pourvoir
  const [ancienne] = await db.select().from(schema.postes).where(eq(schema.postes.idTitulaire, 1010));
  const p2 = await creerPosition(db, rh, e.id, { etablissement: "Magasin de Vélizy", idManagerPoste: 1002, typeContrat: "CDI", salaireReference: 2000, idTitulaire: 1010 });
  assert.ok(p2.ok); if (!p2.ok) return;
  assert.equal(p2.liberee, ancienne.code);
  const [ap] = await db.select().from(schema.postes).where(eq(schema.postes.id, ancienne.id)); assert.equal(ap.statut, "ouvert"); assert.equal(ap.idTitulaire, null);
  const d = await detailEmploi(db, e.id); assert.equal(d!.positions.length, 2); assert.equal(d!.fiche.mission, fiche.mission);
  assert.match((await detailPoste(db, p1.ok ? p1.id : 0))!.fiche, /Mission principale :\nAccueillir/);
  // Codes positions : uniques et filtrables
  const tous = await listerPositions(db); assert.equal(new Set(tous.map((x) => x.p.code)).size, tous.length);
  assert.equal((await listerPositions(db, { emploi: e.code })).length, 2);
  assert.ok((await listerPositions(db, { societe: "Octopus Logistique" })).every((x) => x.p.codeService === "LOG"));
  assert.ok((await listerPositions(db, { manager: "1002" })).every((x) => x.p.idManagerPoste === 1002));
  assert.equal((await feuillePositions(db, { emploi: e.code })).lignes.length, 2);
  assert.equal((await feuilleEmplois(db)).lignes.length, l.length + 2);
  const j = await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "position_creee")); assert.equal(j.length, 2);
});

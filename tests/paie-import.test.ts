import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { lireImportVariables } from "../src/lib/paie-import";
import { calculerPeriode, importerVariables, modeleImport, ouvrirPeriodeComplete, validerPeriodeReg } from "../src/lib/paie-reg-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

test("lecture du fichier : séparateurs, virgule décimale, cellules vides, anomalies localisées", () => {
  const r = lireImportVariables("﻿matricule;nom;prenom;hs25;hs50;hc10;hc25;absence_non_remuneree;prime_libelle;prime_montant;frais_libelle;frais_montant\r\n1004;Noël;Julie;4,5;;;;1;Prime d'objectifs;150,50;;\r\n1005;X;Y;;;;;;;;;\r\n1006;X;Y;0;;;;;;;Taxi;32\r\n");
  assert.deepEqual(r.erreurs, []);
  assert.equal(r.lignes.length, 2); // la ligne entièrement vide est ignorée
  assert.deepEqual(r.lignes[0], { ligne: 2, matricule: 1004, hs25: 4.5, hs50: null, hc10: null, hc25: null, absNonRem: 1, prime: { libelle: "Prime d'objectifs", montant: 150.5 }, frais: null });
  assert.equal(r.lignes[1].hs25, 0); assert.deepEqual(r.lignes[1].frais, { libelle: "Taxi", montant: 32 });
  // séparateur virgule, titres accentués ou en majuscules, libellé par défaut
  const v = lireImportVariables("Matricule,HS25,Prime\n1004,2,100\n");
  assert.deepEqual(v.erreurs, []); assert.deepEqual(v.lignes[0].prime, { libelle: "Prime exceptionnelle", montant: 100 });
  const e = lireImportVariables("matricule;hs25;prime_libelle;prime_montant;bonus\nabc;1;;;\n1004;-3;;;\n1005;deux;;;\n1006;1;;;\n1006;2;;;\n1007;;Prime;;\n").erreurs.join(" | ");
  assert.match(e, /non reconnue : bonus/); assert.match(e, /Ligne 2 : matricule absent ou invalide/); assert.match(e, /Ligne 3 \(matricule 1004\) : valeur illisible dans la colonne hs25 \(« -3 »\)/);
  assert.match(e, /Ligne 4/); assert.match(e, /Ligne 6 : le matricule 1006 apparaît plusieurs fois/); assert.match(e, /Ligne 7 \(matricule 1007\) : prime avec un libellé mais sans montant/);
  assert.match(lireImportVariables("").erreurs[0], /vide/);
  assert.match(lireImportVariables("nom;hs25\nX;1\n").erreurs[0], /matricule/);
});

test("import en base : tout ou rien, fusion avec la saisie existante, pas de doublon au second import", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const u = async (id: number): Promise<Acteur> => { const [x] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, id)); return { idUtilisateur: x.id, idCollaborateur: id, role: x.role as Acteur["role"] }; };
  const rh = await u(1012), col = await u(1004);
  const id = (await ouvrirPeriodeComplete(db, rh, 2026, 3) as unknown as { id: number }).id;
  const modele = (await modeleImport(db, rh, id))!;
  assert.match(modele, /^﻿matricule;nom;prenom;hs25/); assert.ok(modele.split("\r\n").length > 60);
  assert.equal(await modeleImport(db, col, id), null);
  const T = "matricule;hs25;absence_non_remuneree;prime_libelle;prime_montant;frais_montant\n";
  assert.deepEqual(await importerVariables(db, col, id, T + "1004;2;;;;\n"), { ok: false, erreurs: ["Action non autorisée."] });
  // une ligne fautive (500 heures) : rien n'est importé, pas même la ligne correcte
  const ko = await importerVariables(db, rh, id, T + "1004;2;;Prime d'inventaire;200;\n1005;500;;;;\n999999;1;;;;\n");
  assert.equal(ko.ok, false);
  if (!ko.ok) { assert.match(ko.erreurs.join(" "), /999999 n'est pas payé/); }
  const ko2 = await importerVariables(db, rh, id, T + "1004;2;;Prime d'inventaire;200;\n1005;500;;;;\n");
  assert.equal(ko2.ok, false);
  if (!ko2.ok) assert.match(ko2.erreurs[0], /Ligne 3 \(.+\) : Heures supplémentaires/);
  const l = async (m: number) => (await calculerPeriode(db, id, undefined, [m]))!.lignes[0].variables;
  assert.equal((await l(1004)).hs25, 0);
  const ok = await importerVariables(db, rh, id, T + "1004;2;1;Prime d'inventaire;200;45\n1005;3,5;;;;\n");
  assert.deepEqual(ok, { ok: true, importes: 2 });
  let v = await l(1004);
  assert.equal(v.hs25, 2); assert.equal(v.absNonRemJours, 1); assert.equal(v.lignes.length, 2);
  assert.equal((await l(1005)).hs25, 3.5);
  // second import : cellule vide = valeur conservée ; même libellé = remplacement
  assert.equal((await importerVariables(db, rh, id, T + "1004;;;prime d'inventaire;250;\n")).ok, true);
  v = await l(1004);
  assert.equal(v.hs25, 2); assert.equal(v.lignes.length, 2); assert.equal(v.lignes.find((x) => x.nature === "gain_soumis")!.montant, 250);
  const b = (await calculerPeriode(db, id, undefined, [1004]))!.lignes[0].resultat;
  assert.ok(b.remuneration.some((x) => /inventaire/i.test(x.libelle) && x.montant === 250));
  assert.equal((await validerPeriodeReg(db, rh, id)).ok, true);
  const apres = await importerVariables(db, rh, id, T + "1004;1;;;;\n");
  assert.equal(apres.ok, false);
});

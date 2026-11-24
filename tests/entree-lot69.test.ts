import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { codePositionSuivant, contactUrgenceTexte, controlerInfos, REFERENTIEL_EMPLOIS } from "../src/lib/entree";
import { assurerPostesDepuisCollaborateurs, creerContrat, deciderContrat, envoyerEnValidation, genererLienInfos, listerEmplois, listerPositions, postesAPourvoir, signerContrat, soumettreInfos, supprimerPosition, contratParJeton, lireContrat } from "../src/lib/entree-db";
import { genererContratPdf } from "../src/lib/entree-pdf";
import type { Db } from "../src/db/connect";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test("codes position, contact d'urgence en 4 champs", () => {
  assert.equal(codePositionSuivant(["POS-00007", "VENTES-012", "POS-00002"]), "POS-00008"); assert.equal(codePositionSuivant([]), "POS-00001");
  const base = { nationalite: "Française", dateNaissance: "1990-01-01", lieuNaissance: "Lyon", nir: "", telephone: "0612345678", adresse: "1 rue A", codePostal: "75001", ville: "Paris", situationFamiliale: "Célibataire" };
  assert.match(controlerInfos({ ...base, nir: "185057800608491", urgenceNom: "A B", urgenceLien: "Parent", urgenceTelephone: "x" }, "2026-11-20", true, false)!, /téléphone/);
  assert.match(controlerInfos({ ...base, nir: "185057800608491", urgenceNom: "A B", urgenceLien: "Parent", urgenceTelephone: "0611223344", urgenceEmail: "pas-un-mail" }, "2026-11-20", true, false)!, /e-mail/);
  assert.equal(controlerInfos({ ...base, nir: "185057800608491", urgenceNom: "A B", urgenceLien: "Parent", urgenceTelephone: "0611223344" }, "2026-11-20", true, false), null);
  assert.equal(contactUrgenceTexte({ urgenceNom: "Awa Diallo", urgenceLien: "Conjoint(e)", urgenceTelephone: "06 11", urgenceEmail: "a@b.fr" }), "Awa Diallo (Conjoint(e)) · 06 11 · a@b.fr");
  assert.equal(contactUrgenceTexte({ contactUrgence: "ancien format" }), "ancien format");
});

test("recodage POS-, référentiel des emplois, corbeille, signature manuscrite", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerPostesDepuisCollaborateurs(db);
  await db.update(schema.postes).set({ code: "VENTES-777" }).where(eq(schema.postes.id, 1)); // ancien format
  const emplois = await listerEmplois(db);
  const pos = await listerPositions(db);
  assert.ok(pos.every((x) => /^POS-\d{5}$/.test(x.p.code)), "tous les codes position au format POS-");
  assert.equal(new Set(pos.map((x) => x.p.code)).size, pos.length);
  // Référentiel appliqué une seule fois
  const pdg = emplois.find((x) => x.e.code === "EMP-DIR-001");
  if (pdg) { assert.equal(pdg.e.intitule, "PDG"); assert.equal(pdg.e.codeGrille, 10); }
  const appliques = emplois.filter((x) => REFERENTIEL_EMPLOIS.some(([c, i, g]) => c === x.e.code && i === x.e.intitule && g === x.e.codeGrille)).length;
  assert.ok(appliques >= 40, `${appliques} emplois conformes au référentiel`);
  await db.update(schema.emplois).set({ intitule: "Modifié par la RH" }).where(eq(schema.emplois.code, "EMP-RH-001"));
  assert.equal((await listerEmplois(db)).find((x) => x.e.code === "EMP-RH-001")?.e.intitule, "Modifié par la RH", "pas réappliqué ensuite");
  const us = await db.select().from(schema.utilisateurs);
  const A = (u: (typeof us)[number]) => ({ idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: u.role as "RH_ADMIN" });
  const rh = A(us.find((u) => u.role === "RH_ADMIN")!);
  // Corbeille : position sans contrat effacée, position pourvue refusée
  const [ouv, ouv2] = await postesAPourvoir(db);
  assert.equal((await supprimerPosition(db, rh, pos.find((x) => x.p.statut === "pourvu")!.p.id)).ok, false);
  const c = await creerContrat(db, rh, ouv2.p.id, null, { prenom: "Lea", nom: "Martin", emailPerso: "lea@exemple.fr", dateNaissance: null, typeContrat: "CDI", dateDebut: "2027-01-04", dateFin: null, salaireBrut: 2100, tauxTemps: 1 }, "2026-11-20");
  assert.ok(c.ok);
  assert.match((await supprimerPosition(db, rh, ouv2.p.id) as { erreur: string }).erreur, /contrat en cours/);
  const r = await supprimerPosition(db, rh, ouv.p.id); assert.ok(r.ok && r.supprimee);
  assert.equal((await db.select().from(schema.postes).where(eq(schema.postes.id, ouv.p.id))).length, 0);
  // Circuit jusqu'à la signature manuscrite
  const id = c.ok ? c.id : 0;
  const l = await genererLienInfos(db, rh, id, false, "x"); const jeton = l.ok ? l.lien.split("/").pop()! : "";
  const s = await soumettreInfos(db, jeton, { nationalite: "Française", dateNaissance: "1996-03-14", lieuNaissance: "Lyon", nir: "185057800608491", telephone: "0612345678", adresse: "3 rue des Lilas", codePostal: "78140", ville: "Vélizy", situationFamiliale: "Célibataire", urgenceNom: "Paul Martin", urgenceLien: "Parent", urgenceTelephone: "0611223344", urgenceEmail: "" }, [], "2026-11-20");
  assert.ok(s.ok);
  assert.equal((await lireContrat(db, rh, id))!.c.infosSalarie!.contactUrgence, "Paul Martin (Parent) · 0611223344");
  assert.ok((await envoyerEnValidation(db, rh, id)).ok);
  const mgU = us.find((u) => u.idCollaborateur === ouv2.p.idManagerPoste);
  for (let k = 0; k < 3; k++) { const st = (await lireContrat(db, rh, id))!.c.statut; const r2 = await deciderContrat(db, st === "attente_manager" && mgU ? { ...A(mgU), role: mgU.role as "RH_ADMIN" } : rh, id, "valider", ""); assert.ok(r2.ok, `${st} : ${!r2.ok && r2.erreur}`); }
  const ct = (await lireContrat(db, rh, id))!.c;
  assert.equal(ct.statut, "attente_salarie");
  assert.equal((await signerContrat(db, ct.jeton!, { image: "data:image/png;base64,<script>" }, true)).ok, false);
  assert.ok((await signerContrat(db, ct.jeton!, { image: PNG }, true)).ok, "signature manuscrite sans saisie du nom");
  const f = (await lireContrat(db, rh, id))!;
  assert.equal(f.c.statut, "signe"); assert.equal(f.c.signatureSalarie!.image, PNG);
  const pdf = await genererContratPdf(f.c, f.p, { nom: "Octopus", adresse: "Paris" } as never);
  assert.ok(pdf.length > 2000);
  assert.equal(await contratParJeton(db, ct.jeton!), null, "jeton consommé");
});

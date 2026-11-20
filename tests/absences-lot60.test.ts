import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { commentaireAffiche, libelleAbsence } from "../src/lib/gta";
import { listerDemandes, soumettreDemande } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

test("commentaires de démonstration et libellés", () => {
  assert.equal(commentaireAffiche("[démo] données fictives", "CP", 4), "Vacances en famille");
  assert.equal(commentaireAffiche("Retour le 3", "CP", 1), "Retour le 3");
  assert.equal(libelleAbsence("Activité syndicale", "Heures de délégation"), "Activité syndicale : Heures de délégation");
});

test("nouveaux types, motifs, justificatif et liste filtrable", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const id = 1010, pdf = Buffer.from("%PDF-1.4\n%x\n");
  const base = { idCollaborateur: id, dateDebut: "2026-12-07", dateFin: "2026-12-08" };
  assert.equal((await soumettreDemande(db, { ...base, type: "Congé Événement familial" })).ok, false, "motif obligatoire");
  assert.equal((await soumettreDemande(db, { ...base, type: "Activité syndicale", sousType: "Inventé" })).ok, false);
  assert.equal((await soumettreDemande(db, { ...base, type: "Congé Événement familial", sousType: "Naissance", justificatif: { nom: "x.exe", contenu: Buffer.from("MZ") } })).ok, false, "format refusé");
  const r = await soumettreDemande(db, { ...base, type: "Congé Événement familial", sousType: "Naissance", justificatif: { nom: "acte de naissance.pdf", contenu: pdf } });
  assert.ok(r.ok);
  const [d] = await db.select().from(schema.demandesAbsence).where(eq(schema.demandesAbsence.id, r.ok ? r.id : 0));
  assert.equal(d.sousType, "Naissance"); assert.ok(d.idJustificatif);
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, d.idJustificatif!));
  assert.equal(doc.categorie, "Justificatif d'absence"); assert.equal(doc.idCollaborateur, id);
  assert.ok((await soumettreDemande(db, { idCollaborateur: id, type: "Congé Compte Épargne Temps", dateDebut: "2026-12-14", dateFin: "2026-12-15" })).ok);
  assert.ok((await soumettreDemande(db, { idCollaborateur: 1011, type: "Activité syndicale", sousType: "Heures de délégation", dateDebut: "2026-12-14", dateFin: "2026-12-14" })).ok);
  const tout = await listerDemandes(db, undefined, {}, 2);
  assert.equal(tout.total, 3); assert.equal(tout.pages, 2); assert.equal(tout.lignes.length, 2);
  assert.equal((await listerDemandes(db, undefined, { type: "Activité syndicale" })).total, 1);
  assert.equal((await listerDemandes(db, undefined, { du: "2026-12-14", au: "2026-12-31" })).total, 2, "filtre sur la période");
  const parNom = await listerDemandes(db, undefined, { tri: "collaborateur", sens: "asc" });
  assert.ok(parNom.lignes[0].personne.nom.localeCompare(parNom.lignes.at(-1)!.personne.nom, "fr") <= 0);
});

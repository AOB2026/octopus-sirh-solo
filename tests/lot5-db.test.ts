import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { enregistrerVisite, suiviVisites, exportVisitesCsv, historiqueVisites } from "../src/lib/visites-db";
import { statsEffectifs } from "../src/lib/effectifs-db";
import { genererPdfEffectifs } from "../src/lib/effectifs-pdf";
import { soumettreParSubstitution, deciderDemande, type Acteur } from "../src/lib/gta-db";
import { genererDocument, lireDocument } from "../src/lib/adp-db";
import { contenuDocument } from "../src/lib/documents-pdf";
import { getEntreprise } from "../src/lib/parametres";
import type { Db } from "../src/db/connect";

const { utilisateurs, demandesAbsence, journalAudit, collaborateurs } = schema;
const REF = "2026-11-08";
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

test("visites : saisie RH, validations, historique, états", async () => {
  const db = await base(); const rh = await acteur(db, 1012), mgr = await acteur(db, 1002), col = await acteur(db, 1004);
  assert.equal((await enregistrerVisite(db, col, 1004, "2025-01-10", "périodique", REF)).ok, false, "réservé RH");
  assert.equal((await enregistrerVisite(db, mgr, 1004, "2025-01-10", "périodique", REF)).ok, false);
  assert.equal((await enregistrerVisite(db, rh, 1004, "2027-01-10", "périodique", REF)).ok, false, "pas dans le futur");
  assert.equal((await enregistrerVisite(db, rh, 1004, "31/02/2025", "périodique", REF)).ok, false, "date invalide");
  assert.equal((await enregistrerVisite(db, rh, 1004, "2025-01-10", "bidon", REF)).ok, false);
  assert.equal((await enregistrerVisite(db, rh, 1004, "1950-01-10", "périodique", REF)).ok, false);
  assert.equal((await enregistrerVisite(db, rh, 999999, "2025-01-10", "périodique", REF)).ok, false);
  const freelance = (await db.select().from(collaborateurs).where(eq(collaborateurs.typeContrat, "Freelance")))[0];
  assert.equal((await enregistrerVisite(db, rh, freelance.idCollaborateur, "2025-01-10", "périodique", REF)).ok, false);
  assert.equal((await enregistrerVisite(db, rh, 1004, "2021-11-20", "périodique", REF)).ok, true);
  assert.equal((await enregistrerVisite(db, rh, 1004, "2021-11-20", "reprise", REF)).ok, false, "doublon à la même date");
  assert.equal((await enregistrerVisite(db, rh, 1004, "2019-03-01", "embauche", REF)).ok, true, "visite plus ancienne : n'écrase pas la dernière");

  assert.equal(await suiviVisites(db, col, REF), null);
  const l = (await suiviVisites(db, rh, REF))!;
  assert.ok(!l.some((x) => x.idCollaborateur === freelance.idCollaborateur), "freelances exclus");
  const x = l.find((y) => y.idCollaborateur === 1004)!;
  assert.equal(x.etat.derniere, "2021-11-20"); assert.equal(x.etat.echeance, "2026-11-20"); assert.equal(x.etat.statut, "a_planifier");
  assert.ok(l.filter((y) => y.etat.statut === "jamais").length > 50, "la plupart n'ont aucune visite enregistrée");
  assert.equal(l[0].etat.statut, "jamais", "les cas urgents en premier");
  assert.equal((await historiqueVisites(db, rh, 1004)).length, 2);
  assert.equal((await historiqueVisites(db, col, 1004)).length, 0, "pas d'historique médical pour un non-RH");
});

test("visites : export CSV pour la médecine du travail", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  await enregistrerVisite(db, rh, 1004, "2025-06-01", "périodique", REF); // à jour
  await enregistrerVisite(db, rh, 1002, "2021-11-20", "périodique", REF); // à planifier
  assert.equal(await exportVisitesCsv(db, col, REF), null);
  const csv = (await exportVisitesCsv(db, rh, REF))!;
  assert.ok(csv.startsWith("﻿matricule;nom;prenom;date_naissance"));
  const lignes = csv.trim().split("\r\n").slice(1);
  assert.ok(lignes.every((x) => x.split(";").length === 10));
  assert.ok(!lignes.some((x) => x.startsWith("1004;")), "une personne à jour n'est pas exportée");
  assert.ok(lignes.find((x) => x.startsWith("1002;"))!.endsWith("à planifier"));
  assert.ok(lignes.some((x) => x.endsWith("aucune visite enregistrée")));
});

test("effectifs : statistiques réservées aux RH, PDF valide", async () => {
  const db = await base(); const rh = await acteur(db, 1012), mgr = await acteur(db, 1002);
  assert.equal(await statsEffectifs(db, mgr, REF), null);
  const s = (await statsEffectifs(db, rh, REF))!;
  assert.equal(s.total, 100); assert.equal(s.parContrat.reduce((t, c) => t + c.n, 0), 100);
  assert.equal(s.pyramide.reduce((t, c) => t + c.n, 0), 100);
  assert.equal(s.precaires, 19 + 8 + 7); assert.equal(s.tauxPrecaires, 34);
  const pdf = await genererPdfEffectifs(s, await getEntreprise(db), REF);
  assert.equal(Buffer.from(pdf.subarray(0, 5)).toString(), "%PDF-");
});

test("substitution : le RH saisit pour un collaborateur, tracé, mêmes règles métier", async () => {
  const db = await base(); const rh = await acteur(db, 1012), mgr = await acteur(db, 1002), col = await acteur(db, 1004);
  const dem = { idCollaborateur: 1004, type: "CP", dateDebut: "2027-03-01", dateFin: "2027-03-02" };
  assert.equal((await soumettreParSubstitution(db, col, dem)).ok, false, "un collaborateur ne peut pas substituer");
  assert.equal((await soumettreParSubstitution(db, mgr, dem)).ok, false, "un manager non plus");
  assert.equal((await soumettreParSubstitution(db, rh, { ...dem, idCollaborateur: 1012 })).ok, false, "pas pour soi-même");
  assert.equal((await soumettreParSubstitution(db, rh, { ...dem, dateFin: "2027-02-01" })).ok, false, "règles de la GTA appliquées");
  assert.equal((await soumettreParSubstitution(db, rh, { ...dem, dateDebut: "2027-03-01", dateFin: "2027-09-30" })).ok, false, "solde insuffisant");
  const r = await soumettreParSubstitution(db, rh, dem);
  assert.equal(r.ok, true);
  const [d] = await db.select().from(demandesAbsence).where(eq(demandesAbsence.id, (r as unknown as { id: number }).id));
  assert.equal(d.idCollaborateur, 1004); assert.equal(d.saisiePar, rh.idUtilisateur); assert.equal(d.statut, "soumise");
  const [a] = await db.select().from(journalAudit).where(eq(journalAudit.action, "absence_soumise"));
  assert.equal(a.idUtilisateur, rh.idUtilisateur); assert.equal(a.parSubstitutionDe, 1004);
  // le manager décide ensuite normalement
  assert.equal((await deciderDemande(db, d.id, mgr, "validee")).ok, true);
});

test("documents CDC 8.3 : avenant et convocation pré-remplis", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  for (const t of ["avenant", "convocation"]) {
    const r = await genererDocument(db, rh, 1004, t, REF);
    assert.equal(r.ok, true, t);
    const d = await lireDocument(db, rh, (r as unknown as { id: number }).id);
    assert.equal(d!.contenu.subarray(0, 5).toString(), "%PDF-");
  }
  const donnees = { prenom: "Anne", nom: "Dupont", typeContrat: "CDI", intitulePoste: "Gestionnaire paie", niveauClassification: "TAM N1", dateEmbauche: "2020-01-01", dateFinContrat: null, salaireBrutMensuel: 2000, tauxTempsTravail: 1, finEssai: null, dateEdition: REF, service: "RH" };
  const av = contenuDocument("avenant", donnees).paragraphes.join(" ");
  assert.ok(/DUPONT/.test(av) && /Gestionnaire paie/.test(av) && /service RH/.test(av), "nom, poste et service pré-remplis");
  const cv = contenuDocument("convocation", donnees).paragraphes.join(" ");
  assert.ok(/assister/.test(cv) && /cinq jours ouvrables/.test(cv));
  const freelance = (await db.select().from(collaborateurs).where(eq(collaborateurs.typeContrat, "Freelance")))[0];
  assert.equal((await genererDocument(db, rh, freelance.idCollaborateur, "convocation", REF)).ok, false, "pas de procédure disciplinaire pour un freelance");
});

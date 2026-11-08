import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, and } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { soumettreDemande, deciderDemande, annulerDemande, tableauDeBord, historique12Mois, type Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const octets = new Uint8Array(readFileSync("data/collaborateurs.csv"));
const { collaborateurs, demandesAbsence, mouvementsSolde, utilisateurs } = schema;

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, octets, "c.csv", { motDePasseInitial: "x" });
  return db;
}
async function acteur(db: Db, idCollab: number): Promise<Acteur> {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.idCollaborateur, idCollab));
  return { idUtilisateur: u.id, idCollaborateur: idCollab, role: u.role as Acteur["role"] };
}
const fixerSolde = (db: Db, id: number, cp: number, rtt = 3) =>
  db.update(collaborateurs).set({ soldeCp: String(cp), soldeRtt: String(rtt) }).where(eq(collaborateurs.idCollaborateur, id));
const solde = async (db: Db, id: number) => { const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id)); return { cp: Number(c.soldeCp), rtt: Number(c.soldeRtt) }; };

// 1004 est dans l'équipe du manager 1002 ; 1006 est un autre manager ; 1012 est administrateur RH.
test("soumission : durée en jours ouvrés, contrôles de solde, de chevauchement et de période", async () => {
  const db = await base(); await fixerSolde(db, 1004, 10);
  const r = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-06" });
  assert.ok(r.ok && r.jours === 5);
  const trop = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-16", dateFin: "2026-11-23" }); // 6 j ouvrés, 5 dispo
  assert.ok(!trop.ok && /Solde insuffisant/.test(trop.erreur) && /5 j de CP disponible/.test(trop.erreur), JSON.stringify(trop));
  const chevauche = await soumettreDemande(db, { idCollaborateur: 1004, type: "RTT", dateDebut: "2026-11-05", dateFin: "2026-11-05" });
  assert.ok(!chevauche.ok && /chevauche/.test(chevauche.erreur));
  const we = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-14", dateFin: "2026-11-15" });
  assert.ok(!we.ok && /aucun jour ouvré/.test(we.erreur));
  const ferie = await soumettreDemande(db, { idCollaborateur: 1004, type: "Maladie", dateDebut: "2026-11-11", dateFin: "2026-11-11" });
  assert.ok(!ferie.ok && /aucun jour ouvré/.test(ferie.erreur));
  const inverse = await soumettreDemande(db, { idCollaborateur: 1004, type: "Autre", dateDebut: "2026-11-20", dateFin: "2026-11-19" });
  assert.ok(!inverse.ok && /postérieure/.test(inverse.erreur));
  const invalide = await soumettreDemande(db, { idCollaborateur: 1004, type: "Autre", dateDebut: "31/02/2026", dateFin: "2026-11-19" });
  assert.ok(!invalide.ok);
  const typeInconnu = await soumettreDemande(db, { idCollaborateur: 1004, type: "Vacances", dateDebut: "2026-11-20", dateFin: "2026-11-20" });
  assert.ok(!typeInconnu.ok);
});

test("un freelance n'a ni CP ni RTT", async () => {
  const db = await base();
  const [f] = await db.select().from(collaborateurs).where(eq(collaborateurs.typeContrat, "Freelance"));
  const r = await soumettreDemande(db, { idCollaborateur: f.idCollaborateur, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-02" });
  assert.ok(!r.ok && /freelance/i.test(r.erreur));
});

test("validation : le solde baisse, le mouvement est tracé, une seconde décision est refusée", async () => {
  const db = await base(); await fixerSolde(db, 1004, 10);
  const dem = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-06" });
  assert.ok(dem.ok);
  const manager = await acteur(db, 1002);
  const ok = await deciderDemande(db, dem.id, manager, "validee");
  assert.ok(ok.ok);
  assert.equal((await solde(db, 1004)).cp, 5);
  const [m] = await db.select().from(mouvementsSolde).where(eq(mouvementsSolde.idCollaborateur, 1004));
  assert.equal(Number(m.jours), -5);
  const encore = await deciderDemande(db, dem.id, manager, "validee");
  assert.ok(!encore.ok && /déjà été traitée/.test(encore.erreur));
  assert.equal((await solde(db, 1004)).cp, 5, "pas de double déduction");
});

test("droits de décision", async () => {
  const db = await base(); await fixerSolde(db, 1004, 10);
  const dem = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-02" });
  assert.ok(dem.ok);
  const autreManager = await deciderDemande(db, dem.id, await acteur(db, 1006), "validee");
  assert.ok(!autreManager.ok && /pas le droit/.test(autreManager.erreur));
  const collegue = await deciderDemande(db, dem.id, await acteur(db, 1001), "validee");
  assert.ok(!collegue.ok && /pas le droit/.test(collegue.erreur));
  const soiMeme = await deciderDemande(db, dem.id, await acteur(db, 1004), "validee");
  assert.ok(!soiMeme.ok && /propre demande/.test(soiMeme.erreur));
  assert.equal((await solde(db, 1004)).cp, 10);
  const rh = await deciderDemande(db, dem.id, await acteur(db, 1012), "validee");
  assert.ok(rh.ok, "l'administrateur RH peut décider");
  assert.equal((await solde(db, 1004)).cp, 9);
});

test("refus : motif obligatoire, solde inchangé", async () => {
  const db = await base(); await fixerSolde(db, 1004, 10);
  const dem = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-03" });
  assert.ok(dem.ok);
  const manager = await acteur(db, 1002);
  const sans = await deciderDemande(db, dem.id, manager, "refusee", " ");
  assert.ok(!sans.ok && /motif/.test(sans.erreur));
  const avec = await deciderDemande(db, dem.id, manager, "refusee", "Période de forte activité");
  assert.ok(avec.ok);
  assert.equal((await solde(db, 1004)).cp, 10);
  const [d] = await db.select().from(demandesAbsence).where(eq(demandesAbsence.id, dem.id));
  assert.equal(d.statut, "refusee");
  assert.equal(d.motifDecision, "Période de forte activité");
});

test("solde insuffisant au moment de la validation : rien n'est modifié", async () => {
  const db = await base(); await fixerSolde(db, 1004, 5);
  const dem = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-06" });
  assert.ok(dem.ok);
  await fixerSolde(db, 1004, 2); // le solde a baissé entre-temps
  const r = await deciderDemande(db, dem.id, await acteur(db, 1002), "validee");
  assert.ok(!r.ok && /insuffisant/.test(r.erreur));
  const [d] = await db.select().from(demandesAbsence).where(eq(demandesAbsence.id, dem.id));
  assert.equal(d.statut, "soumise", "la demande reste en attente");
  assert.equal((await solde(db, 1004)).cp, 2);
});

test("annulation : seulement sa propre demande en attente", async () => {
  const db = await base(); await fixerSolde(db, 1004, 10);
  const a = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-02" });
  const b = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-03", dateFin: "2026-11-03" });
  assert.ok(a.ok && b.ok);
  assert.ok(!(await annulerDemande(db, a.id, 1008)).ok, "pas celle d'un autre");
  assert.ok((await annulerDemande(db, a.id, 1004)).ok);
  assert.ok(!(await annulerDemande(db, a.id, 1004)).ok, "déjà annulée");
  await deciderDemande(db, b.id, await acteur(db, 1002), "validee");
  assert.ok(!(await annulerDemande(db, b.id, 1004)).ok, "une demande validée ne s'annule pas");
  // la période annulée est de nouveau disponible
  assert.ok((await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-02" })).ok);
});

test("tableau de bord manager (date de référence 4 novembre 2026)", async () => {
  const db = await base(); await fixerSolde(db, 1004, 10); await fixerSolde(db, 1008, 10);
  const v = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2026-11-02", dateFin: "2026-11-06" });
  assert.ok(v.ok);
  await deciderDemande(db, v.id, await acteur(db, 1002), "validee");
  const p = await soumettreDemande(db, { idCollaborateur: 1008, type: "RTT", dateDebut: "2026-11-23", dateFin: "2026-11-23" });
  assert.ok(p.ok);
  await soumettreDemande(db, { idCollaborateur: 1001, type: "Autre", dateDebut: "2026-11-03", dateFin: "2026-11-03" }); // autre équipe

  const t = await tableauDeBord(db, eq(collaborateurs.idManager, 1002), "2026-11-04", null);
  assert.equal(t.equipe.length, 5);
  assert.deepEqual(t.enAttente.map((d) => d.idCollaborateur), [1008]);
  assert.deepEqual(t.absentsSemaine.map((d) => d.idCollaborateur), [1004]);
  assert.deepEqual(t.joursMois.map((j) => [j.personne.id, j.jours]), [[1004, 5]]);
  assert.ok(t.soldeMoyenCp !== null && t.soldeMoyenRtt !== null);

  const h = await historique12Mois(db, 1004, "2026-11-04");
  assert.equal(h.length, 1);
  assert.equal((await historique12Mois(db, 1004, "2028-01-01")).length, 0, "plus de 12 mois : hors historique");
});

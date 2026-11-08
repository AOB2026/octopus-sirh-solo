import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { basculerActivation, changerRole, compteVerrouille, debloquerCompte, genererMotDePasseProvisoire, listerComptes, reinitialiserMotDePasse, ECHECS_MAX } from "../src/lib/compte-db";
import { compterNonLues, listerNotifications, marquerToutesLues, notifier } from "../src/lib/notifications-db";
import { soumettreParSubstitution, soumettreDemande, deciderDemande, type Acteur } from "../src/lib/gta-db";
import { grilleMois, moisValide, moisVoisin, jourSemaine } from "../src/lib/calendrier";
import { verifierMotDePasse } from "../src/lib/password";
import type { Db } from "../src/db/connect";

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  return db;
}
const uid = async (db: Db, idCollab: number) => (await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, idCollab)))[0];
async function acteurDe(db: Db, idCollab: number): Promise<Acteur> { const u = await uid(db, idCollab); return { idUtilisateur: u.id, idCollaborateur: idCollab, role: u.role as Acteur["role"] }; }
async function premierRh(db: Db, ignorer: number[] = []) {
  const l = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "RH_ADMIN"));
  const u = l.find((x) => x.idCollaborateur !== null && !ignorer.includes(x.id))!; return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: "RH_ADMIN" as const };
}

test("mot de passe provisoire : lisible, robuste, différent à chaque fois", () => {
  const a = genererMotDePasseProvisoire(), b = genererMotDePasseProvisoire();
  assert.match(a, /^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{3}$/);
  assert.ok(/[0-9]/.test(a) && /[A-Za-z]/.test(a)); assert.notEqual(a, b);
});

test("réinitialisation : réservée aux RH, remplace le mot de passe, impose le changement et débloque", async () => {
  const db = await base();
  const rh = await premierRh(db);
  const cible = await uid(db, 1001);
  const col = await acteurDe(db, 1001);
  assert.equal((await reinitialiserMotDePasse(db, { idUtilisateur: col.idUtilisateur, role: "COLLABORATEUR" }, cible.id)).ok, false, "un collaborateur ne peut pas");
  assert.equal((await reinitialiserMotDePasse(db, rh, rh.idUtilisateur)).ok, false, "pas pour soi-même");
  // verrouillage par 5 échecs, puis réinitialisation
  for (let i = 0; i < ECHECS_MAX; i++) await db.insert(schema.journalAudit).values({ action: "connexion_echec", objet: cible.email.toLowerCase() });
  assert.equal(await compteVerrouille(db, cible.email.toLowerCase()), true);
  const r = await reinitialiserMotDePasse(db, rh, cible.id);
  assert.ok(r.ok); if (!r.ok) return;
  const [apres] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.id, cible.id));
  assert.equal(await verifierMotDePasse(r.motDePasse, apres.motDePasseHash), true);
  assert.equal(await verifierMotDePasse("Initial!2026", apres.motDePasseHash), false);
  assert.equal(apres.mdpAChanger, true);
  assert.equal(await compteVerrouille(db, cible.email.toLowerCase()), false, "la réinitialisation débloque");
  assert.equal(apres.motDePasseHash.includes(r.motDePasse), false, "jamais en clair");
});

test("déblocage manuel, puis nouveaux échecs comptés à partir du déblocage", async () => {
  const db = await base(); const rh = await premierRh(db); const c = await uid(db, 1002);
  for (let i = 0; i < ECHECS_MAX; i++) await db.insert(schema.journalAudit).values({ action: "connexion_echec", objet: c.email.toLowerCase() });
  assert.equal(await compteVerrouille(db, c.email.toLowerCase()), true);
  assert.equal((await debloquerCompte(db, { idUtilisateur: c.id, role: "COLLABORATEUR" }, c.id)).ok, false);
  assert.equal((await debloquerCompte(db, rh, c.id)).ok, true);
  assert.equal(await compteVerrouille(db, c.email.toLowerCase()), false);
  await db.insert(schema.journalAudit).values({ action: "connexion_echec", objet: c.email.toLowerCase() });
  assert.equal(await compteVerrouille(db, c.email.toLowerCase()), false, "1 échec après déblocage ne reverrouille pas");
});

test("désactivation et rôle : garde-fous (soi-même, dernier administrateur)", async () => {
  const db = await base(); const rh = await premierRh(db); const c = await uid(db, 1003);
  assert.equal((await basculerActivation(db, rh, rh.idUtilisateur, false)).ok, false, "pas soi-même");
  assert.equal((await basculerActivation(db, { idUtilisateur: c.id, role: "COLLABORATEUR" }, c.id, false)).ok, false);
  assert.equal((await basculerActivation(db, rh, c.id, false)).ok, true);
  assert.equal((await listerComptes(db, { etat: "inactif" })).length, 1);
  assert.equal((await basculerActivation(db, rh, c.id, true)).ok, true);
  assert.equal((await changerRole(db, rh, c.id, "MANAGER")).ok, true);
  const [m] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, 1003));
  assert.equal(m.profilAcces, "MANAGER", "le profil du collaborateur suit le compte");
  assert.equal((await changerRole(db, rh, c.id, "SUPERMAN")).ok, false);
  assert.equal((await changerRole(db, rh, rh.idUtilisateur, "COLLABORATEUR")).ok, false, "pas son propre rôle");
  // dernier administrateur : on rétrograde tous les autres, puis on tente de désactiver le dernier
  const admins = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "RH_ADMIN"));
  for (const a of admins) if (a.id !== rh.idUtilisateur) await db.update(schema.utilisateurs).set({ role: "COLLABORATEUR" }).where(eq(schema.utilisateurs.id, a.id));
  const autre = await premierRh(db, []); // le seul restant : rh
  const faux = { idUtilisateur: c.id, role: "RH_ADMIN" as const };
  assert.equal((await basculerActivation(db, faux, autre.idUtilisateur, false)).ok, false, "le dernier administrateur actif ne peut pas être désactivé");
});

test("notifications : création, comptage, lecture, destinataires dédoublonnés", async () => {
  const db = await base(); const c = await uid(db, 1001);
  await notifier(db, [c.id, c.id], { titre: "Test", message: "m", lien: "/accueil" });
  assert.equal(await compterNonLues(db, c.id), 1);
  assert.equal((await listerNotifications(db, c.id))[0].titre, "Test");
  await marquerToutesLues(db, c.id);
  assert.equal(await compterNonLues(db, c.id), 0);
  await notifier(db, [], { titre: "Personne" });
});

test("GTA : le manager est notifié d'une demande, le collaborateur de la décision", async () => {
  const db = await base();
  const [col] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, 1004));
  const idMgr = col.idManager!; const mgr = await acteurDe(db, idMgr); const me = await acteurDe(db, 1004);
  const r = await soumettreDemande(db, { idCollaborateur: 1004, type: "CP", dateDebut: "2027-03-01", dateFin: "2027-03-02", idUtilisateur: me.idUtilisateur });
  assert.ok(r.ok); if (!r.ok) return;
  assert.equal(await compterNonLues(db, mgr.idUtilisateur), 1, "manager prévenu");
  assert.ok((await deciderDemande(db, r.id, mgr, "refusee", "Période chargée")).ok);
  const n = await listerNotifications(db, me.idUtilisateur);
  assert.match(n[0].titre, /refusée/); assert.match(n[0].message ?? "", /Période chargée/);
});

test("quatre yeux : le RH qui a saisi une absence par substitution ne peut pas la valider", async () => {
  const db = await base(); const rh = await premierRh(db);
  const r = await soumettreParSubstitution(db, rh, { idCollaborateur: 1004, type: "CP", dateDebut: "2027-04-05", dateFin: "2027-04-06" });
  assert.ok(r.ok); if (!r.ok) return;
  const refus = await deciderDemande(db, r.id, rh, "validee");
  assert.equal(refus.ok, false); assert.match(refus.ok ? "" : refus.erreur, /autre responsable/);
});

test("calendrier : grille du mois, semaines complètes du lundi au dimanche", () => {
  assert.equal(jourSemaine("2026-11-02"), 0); assert.equal(jourSemaine("2026-11-08"), 6);
  const g = grilleMois(2026, 11);
  assert.equal(g[0][0].iso, "2026-10-26"); assert.equal(g[g.length - 1][6].iso, "2026-12-06");
  assert.ok(g.every((s) => s.length === 7)); assert.equal(g.flat().filter((j) => j.dansMois).length, 30);
  assert.equal(g.flat().find((j) => j.iso === "2026-11-11")?.ferie, true, "11 novembre férié");
  assert.deepEqual(moisVoisin(2026, 1, -1), { annee: 2025, mois: 12 }); assert.deepEqual(moisVoisin(2026, 12, 1), { annee: 2027, mois: 1 });
  assert.deepEqual(moisValide("2027-13", "2026-11-04"), { annee: 2026, mois: 11 }); assert.deepEqual(moisValide(undefined, "2026-11-04"), { annee: 2026, mois: 11 });
});

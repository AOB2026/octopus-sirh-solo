import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { affectationsDe, affecterCycle, annulerAffectation, assurerAffectationsInitiales, assurerCyclesDefaut, cyclesEnVigueur, enregistrerCycle, activerCycle, listerCycles, tableauCycles, type Auteur } from "../src/lib/cycles-db";
import { authentifierPourApi, creerCle, referentiel, revoquerCle, verifierCle } from "../src/lib/api-robot";
import { setDateReference } from "../src/lib/parametres";
import type { Db } from "../src/db/connect";

const { utilisateurs, collaborateurs } = schema;
async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Octopus!2026" });
  await setDateReference(db, "2026-11-10");
  await assurerCyclesDefaut(db); await assurerAffectationsInitiales(db);
  return db;
}
async function acteur(db: Db, id: number): Promise<Auteur> {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.idCollaborateur, id));
  return { idUtilisateur: u.id, idCollaborateur: id, role: u.role as Auteur["role"] };
}
const ROBOT: Auteur = { idUtilisateur: null, idCollaborateur: null, role: "ROBOT" };
async function unSalarie(db: Db, filtre: (c: typeof collaborateurs.$inferSelect) => boolean) { return (await db.select().from(collaborateurs)).filter(filtre)[0]; }

test("cycles par défaut et affectations initiales : selon le contrat, sans doublon au second passage", async () => {
  const db = await base();
  assert.equal(await assurerCyclesDefaut(db), 0); assert.equal(await assurerAffectationsInitiales(db), 0);
  const cycles = await listerCycles(db);
  assert.equal(cycles.length, 9);
  assert.equal(cycles.find((c) => c.code === "STD-35")!.affectes, 82 - (await db.select().from(collaborateurs)).filter((c) => c.typeContrat === "Freelance" && Number(c.tauxTempsTravail) === 1).length);
  const tp = await unSalarie(db, (c) => Number(c.tauxTempsTravail) === 0.8 && c.typeContrat !== "Freelance");
  assert.equal((await cyclesEnVigueur(db, [tp.idCollaborateur], "2026-11-10")).get(tp.idCollaborateur)!.code, "TP80-4J");
  const fr = await unSalarie(db, (c) => c.typeContrat === "Freelance");
  assert.equal((await cyclesEnVigueur(db, [fr.idCollaborateur], "2026-11-10")).size, 0);
});

test("définition d'un cycle : droits, contrôles, verrouillage une fois attribué", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  const p = { debut: "08:00", fin: "16:00", pause: 60 };
  const def = { code: "test-35", libelle: "Test", description: "", semaines: [[p, p, p, p, p, null, null]] };
  assert.equal((await enregistrerCycle(db, col, def)).ok, false);
  const r = await enregistrerCycle(db, rh, def); assert.equal(r.ok, true);
  assert.match(((await enregistrerCycle(db, rh, def)) as { erreur: string }).erreur, /déjà utilisé/);
  assert.match(((await enregistrerCycle(db, rh, { ...def, code: "X2", semaines: [[{ debut: "06:00", fin: "19:00", pause: 30 }, null, null, null, null, null, null]] })) as { erreur: string }).erreur, /10 h/);
  const std = (await listerCycles(db)).find((c) => c.code === "STD-35")!;
  assert.match(((await enregistrerCycle(db, rh, { ...std, semaines: def.semaines }, std.id)) as { erreur: string }).erreur, /déjà attribué/);
  assert.equal((await enregistrerCycle(db, rh, { ...std, libelle: "Standard renommé" }, std.id)).ok, true);
  assert.equal((await activerCycle(db, rh, std.id, false)).ok, true);
  assert.match((await affecterCycle(db, rh, { ids: [1004], codeCycle: "STD-35", dateEffet: "2026-12-01", motif: "x" })).erreur!, /désactivé/);
});

test("changement de cycle : contrôles, tout ou rien, historique, annulation", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  const plein = await unSalarie(db, (c) => Number(c.tauxTempsTravail) === 1 && c.typeContrat === "CDI" && c.dateEmbauche < "2026-01-01");
  const partiel = await unSalarie(db, (c) => Number(c.tauxTempsTravail) === 0.5 && c.typeContrat !== "Freelance");
  const mgr = await acteur(db, plein.idManager ?? 1012);
  // droits
  assert.match((await affecterCycle(db, { ...mgr, role: "MANAGER" }, { ids: [plein.idCollaborateur], codeCycle: "MATIN-35", dateEffet: "2026-12-01", motif: "x" })).erreur!, /RH/);
  // demande incomplète
  assert.match((await affecterCycle(db, rh, { ids: [plein.idCollaborateur], codeCycle: "MATIN-35", dateEffet: "2026-12-01", motif: " " })).erreur!, /motif/);
  assert.match((await affecterCycle(db, rh, { ids: [plein.idCollaborateur], codeCycle: "INCONNU", dateEffet: "2026-12-01", motif: "x" })).erreur!, /inconnu/);
  // tout ou rien : le temps partiel bloque, rien n'est appliqué
  const mixte = await affecterCycle(db, rh, { ids: [plein.idCollaborateur, partiel.idCollaborateur, 999999], codeCycle: "MATIN-35", dateEffet: "2026-12-01", motif: "Réorganisation" });
  assert.equal(mixte.ok, false); assert.equal(mixte.applique, false);
  assert.equal(mixte.resultats.find((r) => r.idCollaborateur === plein.idCollaborateur)!.ok, true);
  assert.match(mixte.resultats.find((r) => r.idCollaborateur === partiel.idCollaborateur)!.erreurs[0], /avenant/);
  assert.match(mixte.resultats.find((r) => r.idCollaborateur === 999999)!.erreurs[0], /inconnu/);
  assert.equal((await affectationsDe(db, rh, plein.idCollaborateur)).length, 1);
  // simulation : contrôles sans écriture
  const sim = await affecterCycle(db, rh, { ids: [plein.idCollaborateur], codeCycle: "MATIN-35", dateEffet: "2026-12-01", motif: "Réorganisation", simulation: true });
  assert.equal(sim.ok, true); assert.equal(sim.applique, false);
  // application
  const ok = await affecterCycle(db, rh, { ids: [plein.idCollaborateur], codeCycle: "MATIN-35", dateEffet: "2026-12-01", motif: "Réorganisation" });
  assert.equal(ok.applique, true);
  const h = await affectationsDe(db, rh, plein.idCollaborateur);
  assert.equal(h.length, 2); assert.equal(h[0].code, "MATIN-35"); assert.equal(h[0].dateFin, null); assert.equal(h[1].dateFin, "2026-11-30");
  assert.equal((await cyclesEnVigueur(db, [plein.idCollaborateur], "2026-11-30")).get(plein.idCollaborateur)!.code, "STD-35");
  assert.equal((await cyclesEnVigueur(db, [plein.idCollaborateur], "2026-12-01")).get(plein.idCollaborateur)!.code, "MATIN-35");
  // notifications
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.idCollaborateur, plein.idCollaborateur));
  assert.ok((await db.select().from(schema.notifications).where(eq(schema.notifications.idUtilisateur, u.id))).some((n) => /cycle horaire change/.test(n.titre)));
  // incohérences de calendrier
  const e = async (d: string, code = "APREM-35") => (await affecterCycle(db, rh, { ids: [plein.idCollaborateur], codeCycle: code, dateEffet: d, motif: "x" })).resultats[0].erreurs.join(" ");
  assert.match(await e("2026-11-20"), /changement ultérieur/);
  assert.match(await e("2026-12-01"), /déjà enregistré à cette date/);
  assert.match(await e("2027-01-01", "MATIN-35"), /Déjà affecté/);
  assert.match(await e("2000-01-01"), /embauche/);
  // tableau et droits de lecture
  const tab = await tableauCycles(db, rh, "2026-11-10");
  assert.equal(tab.find((x) => x.id === plein.idCollaborateur)!.aVenir!.code, "MATIN-35");
  const autre = await acteur(db, partiel.idCollaborateur);
  assert.deepEqual(await affectationsDe(db, { ...autre, role: "COLLABORATEUR" }, plein.idCollaborateur), []);
  assert.equal((await affectationsDe(db, { ...(await acteur(db, plein.idCollaborateur)), role: "COLLABORATEUR" }, plein.idCollaborateur)).length, 2);
  // annulation : seul le plus récent, jamais le cycle initial
  assert.match(((await annulerAffectation(db, rh, h[1].id)) as { erreur: string }).erreur, /plus récent/);
  assert.equal((await annulerAffectation(db, autre.role === "RH_ADMIN" ? { ...autre, role: "COLLABORATEUR" } : autre, h[0].id)).ok, false);
  assert.equal((await annulerAffectation(db, rh, h[0].id)).ok, true);
  const apres = await affectationsDe(db, rh, plein.idCollaborateur);
  assert.equal(apres.length, 1); assert.equal(apres[0].dateFin, null);
  assert.match(((await annulerAffectation(db, rh, apres[0].id)) as { erreur: string }).erreur, /initial/);
});

test("robot : référence obligatoire, pas de doublon si la demande est rejouée, rétroactivité limitée", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  const s = await unSalarie(db, (c) => Number(c.tauxTempsTravail) === 1 && c.typeContrat === "CDI" && c.dateEmbauche < "2026-01-01");
  const d = { ids: [s.idCollaborateur], codeCycle: "APREM-35", dateEffet: "2026-11-16", motif: "Demande du responsable" };
  assert.match((await affecterCycle(db, ROBOT, d)).erreur!, /référence/);
  const r1 = await affecterCycle(db, ROBOT, { ...d, reference: "GRH-2026-0001" });
  assert.equal(r1.applique, true);
  const r2 = await affecterCycle(db, ROBOT, { ...d, reference: "GRH-2026-0001" });
  assert.equal(r2.ok, true); assert.equal(r2.dejaTraite, true); assert.equal(r2.applique, false);
  assert.equal((await affectationsDe(db, rh, s.idCollaborateur)).length, 2);
  assert.equal((await affectationsDe(db, rh, s.idCollaborateur))[0].origine, "robot");
  assert.match((await affecterCycle(db, ROBOT, { ...d, codeCycle: "MATIN-35", reference: "GRH-2026-0001" })).erreur!, /déjà servi/);
  const autre = await unSalarie(db, (c) => Number(c.tauxTempsTravail) === 1 && c.typeContrat === "CDI" && c.dateEmbauche < "2026-01-01" && c.idCollaborateur !== s.idCollaborateur);
  const retro = await affecterCycle(db, ROBOT, { ids: [autre.idCollaborateur], codeCycle: "APREM-35", dateEffet: "2026-08-01", motif: "x", reference: "GRH-2026-0002" });
  assert.match(retro.resultats[0].erreurs[0], /rétroactive/);
  assert.equal((await affecterCycle(db, rh, { ids: [autre.idCollaborateur], codeCycle: "APREM-35", dateEffet: "2026-08-01", motif: "Régularisation" })).applique, true);
});

test("accès des applications tierces : clés, droits, authentification, référentiel par périmètre", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  assert.equal((await creerCle(db, col, "x", ["cycles"])).ok, false);
  assert.equal((await creerCle(db, rh, "x", ["inconnue"])).ok, false);
  const k = await creerCle(db, rh, "Robot", ["cycles", "lecture"]); assert.equal(k.ok, true);
  if (!k.ok) return;
  assert.match(k.cle, /^oct_/);
  assert.equal((await verifierCle(db, `Bearer ${k.cle}`, "cycles"))!.nom, "Robot");
  assert.equal(await verifierCle(db, `Bearer ${k.cle}`, "authentification"), null); // droit non accordé
  assert.equal(await verifierCle(db, `Bearer ${k.cle}x`, "cycles"), null);
  assert.equal(await verifierCle(db, null, "cycles"), null);
  assert.equal(await verifierCle(db, k.cle, "cycles"), null); // sans « Bearer »
  const [ligne] = await db.select().from(schema.clesApi);
  assert.ok(!JSON.stringify(ligne).includes(k.cle), "la clé n'est jamais stockée en clair");
  assert.equal((await revoquerCle(db, rh, ligne.id)).ok, true);
  assert.equal(await verifierCle(db, `Bearer ${k.cle}`, "cycles"), null);
  process.env.ROBOT_API_KEY = "cle-environnement-0123456789abcdef";
  assert.ok(await verifierCle(db, "Bearer cle-environnement-0123456789abcdef", "authentification"));
  delete process.env.ROBOT_API_KEY;
  // authentification
  const [uRh] = await db.select().from(utilisateurs).where(eq(utilisateurs.id, rh.idUtilisateur!));
  const a = await authentifierPourApi(db, uRh.email.toUpperCase(), "Octopus!2026");
  assert.equal(a.ok, true); if (a.ok) assert.equal(a.utilisateur.role, "RH_ADMIN");
  for (let i = 0; i < 5; i++) assert.equal((await authentifierPourApi(db, uRh.email, "faux")).ok, false);
  assert.equal(((await authentifierPourApi(db, uRh.email, "Octopus!2026")) as { verrouille?: boolean }).verrouille, true);
  // référentiel
  const tout = (await referentiel(db, rh.idUtilisateur!))!;
  assert.ok(tout.collaborateurs.length > 80 && tout.cycles.length === 9 && !("salaire" in tout.collaborateurs[0]));
  const m = await unSalarie(db, (c) => c.profilAcces === "MANAGER");
  const equipe = (await db.select().from(collaborateurs)).filter((c) => c.idManager === m.idCollaborateur && c.typeContrat !== "Freelance" && c.statut === "en_poste");
  const rm = (await referentiel(db, (await acteur(db, m.idCollaborateur)).idUtilisateur!))!;
  assert.equal(rm.collaborateurs.filter((c) => c.id !== m.idCollaborateur).length, equipe.length);
  assert.equal((await referentiel(db, col.idUtilisateur!))!.collaborateurs.length, 1);
  assert.equal(await referentiel(db, 999999), null);
});

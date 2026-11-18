import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, and, isNotNull } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { deposerSignalement, mesSignalements, signalementsRh, traiterSignalement, equipeDirecte } from "../src/lib/rps-db";
import { chercherConnaissance } from "../src/lib/assistant";
import type { Db } from "../src/db/connect";

test("RPS : signalement confidentiel, détresse réservée au manager de l'équipe, suivi RH", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const us = await db.select().from(schema.utilisateurs).where(isNotNull(schema.utilisateurs.idCollaborateur));
  const act = (u: typeof us[number]) => ({ idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: u.role as "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" });
  const sal = act(us.find((u) => u.role === "COLLABORATEUR")!);
  const rh = us.filter((u) => u.role === "RH_ADMIN").map(act);
  const mgr = act(us.find((u) => u.role === "MANAGER")!);
  const D = "Depuis trois semaines, mon responsable me rabaisse devant l'équipe.";
  assert.equal((await deposerSignalement(db, sal, { type: "harcelement_moral", qualite: "victime", description: "court", souhaiteEtreRappele: true })).ok, false);
  assert.equal((await deposerSignalement(db, sal, { type: "detresse", qualite: "manager", idConcerne: 1004, description: D, souhaiteEtreRappele: true })).ok, false);
  const r = await deposerSignalement(db, sal, { type: "harcelement_moral", qualite: "victime", description: D, personnesMisesEnCause: "X", souhaiteEtreRappele: true });
  assert.ok(r.ok);
  // journal sans contenu
  const [j] = await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "rps_signalement"));
  assert.ok(!JSON.stringify(j.detail).includes("rabaisse"));
  // notifications RH sans détail
  const notifs = await db.select().from(schema.notifications).where(eq(schema.notifications.idUtilisateur, rh[0].idUtilisateur));
  assert.ok(notifs.length >= 1 && notifs.every((n) => !(n.message ?? "").includes("rabaisse")));
  assert.equal((await signalementsRh(db, sal)), null);
  assert.equal((await signalementsRh(db, rh[0]))!.length, 1);
  assert.equal((await mesSignalements(db, sal)).length, 1);
  assert.equal((await mesSignalements(db, mgr)).length, 0);
  // détresse : manager de l'équipe uniquement
  const eqm = await equipeDirecte(db, mgr); assert.ok(eqm.length > 0);
  const autre = (await db.select().from(schema.collaborateurs)).find((c) => c.idManager !== mgr.idCollaborateur && c.idCollaborateur !== mgr.idCollaborateur)!;
  assert.equal((await deposerSignalement(db, mgr, { type: "detresse", qualite: "manager", idConcerne: autre.idCollaborateur, description: D, souhaiteEtreRappele: true })).ok, false);
  assert.ok((await deposerSignalement(db, mgr, { type: "detresse", qualite: "manager", idConcerne: eqm[0].id, description: "Isolement marqué et propos inquiétants depuis lundi.", souhaiteEtreRappele: true })).ok);
  // suivi RH
  const id = r.ok ? r.id : 0;
  assert.equal((await traiterSignalement(db, sal, id, "clos", "Note test")).ok, false);
  assert.equal((await traiterSignalement(db, rh[0], id, "pris_en_charge", "")).ok, false);
  assert.ok((await traiterSignalement(db, rh[0], id, "pris_en_charge", "Entretien fixé jeudi")).ok);
  const [s] = await db.select().from(schema.rpsSignalements).where(eq(schema.rpsSignalements.id, id));
  assert.equal(s.statut, "pris_en_charge"); assert.equal(s.suivi.length, 1);
  assert.ok((await db.select().from(schema.notifications).where(and(eq(schema.notifications.idUtilisateur, sal.idUtilisateur)))).some((n) => /pris en charge/.test(n.titre)));
  // Octo oriente
  assert.equal(chercherConnaissance("je me sens harcelé au travail")[0]?.id, "rps");
});

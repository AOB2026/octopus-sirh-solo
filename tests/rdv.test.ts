import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { depuisHeureParis, versHeureParis, suggererCreneaux, lienVisioValide } from "../src/lib/rdv";
import { creerRdv, choisirCreneau, validerRdv, modifierRdv, reporterRdv, annulerRdv, lireRdv, evenementsRdv, invitables, suggestions, nbRdvARepondre } from "../src/lib/rdv-db";
import type { Db } from "../src/db/connect";

test("fuseau de Paris et suggestions de créneaux", () => {
  assert.equal(depuisHeureParis("2026-12-03T14:30")!.toISOString(), "2026-12-03T13:30:00.000Z", "hiver : UTC+1");
  assert.equal(depuisHeureParis("2027-07-01T09:00")!.toISOString(), "2027-07-01T07:00:00.000Z", "été : UTC+2");
  assert.equal(versHeureParis(new Date("2026-12-03T13:30:00Z")), "2026-12-03T14:30");
  const s = suggererCreneaux(new Date("2026-12-23T10:00:00Z"), 60, [], new Set(["2026-12-24"]), 9);
  assert.ok(s.every((c) => ![0, 6].includes(new Date(c.debut).getUTCDay())), "pas de week-end");
  assert.ok(!s.some((c) => versHeureParis(c.debut).startsWith("2026-12-25")), "pas le 25 décembre (férié)");
  assert.ok(!s.some((c) => versHeureParis(c.debut).startsWith("2026-12-24")), "pas un jour d'absence");
  const occ = [{ debut: depuisHeureParis("2026-12-28T09:00")!, fin: depuisHeureParis("2026-12-28T18:00")! }];
  assert.ok(!suggererCreneaux(new Date("2026-12-27T10:00:00Z"), 60, occ, new Set(), 3).some((c) => versHeureParis(c.debut).startsWith("2026-12-28")));
  assert.ok(lienVisioValide("https://meet.jit.si/Octopus-abc") && lienVisioValide("https://teams.microsoft.com/l/meetup-join/x") && !lienVisioValide("http://exemple.fr"));
});

test("parcours : proposition, choix, validation, calendrier, modification, report, suppression", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const us = await db.select().from(schema.utilisateurs);
  const act = (idc: number) => { const u = us.find((x) => x.idCollaborateur === idc)!; return { idUtilisateur: u.id, idCollaborateur: idc, role: u.role as "MANAGER" | "COLLABORATEUR" | "RH_ADMIN" }; };
  const mgr = act(1002);
  const equipe = await invitables(db, mgr); assert.ok(equipe.length >= 2);
  const [p1, p2] = equipe;
  const autre = (await db.select().from(schema.collaborateurs)).find((c) => c.idManager !== 1002 && c.idCollaborateur !== 1002)!;
  const maintenant = new Date("2026-11-20T08:00:00Z");
  const sug = await suggestions(db, mgr, 60, maintenant); assert.ok(sug.length >= 6);
  const cr = sug.slice(0, 3).map((c) => c.debut);
  const base = { titre: "Point mensuel", type: "projet", modalite: "visio", dureeMin: 60, mode: "individuel", participants: [p1.id, p2.id], creneaux: cr };
  assert.equal((await creerRdv(db, act(p1.id), base, maintenant)).ok, false, "un collaborateur ne propose pas");
  assert.equal((await creerRdv(db, mgr, { ...base, participants: [autre.idCollaborateur] }, maintenant)).ok, false, "hors équipe");
  assert.equal((await creerRdv(db, mgr, { ...base, creneaux: [new Date("2026-11-19T10:00:00Z")] }, maintenant)).ok, false, "créneau passé");
  const r = await creerRdv(db, mgr, base, maintenant); assert.ok(r.ok);
  const id = r.ok ? r.id : 0;
  let l = await lireRdv(db, mgr, id); assert.ok(l!.rdv.lienVisio?.startsWith("https://meet.jit.si/Octopus-"));
  assert.equal(await lireRdv(db, act(autre.idCollaborateur), id), null, "invisible pour les autres");
  assert.equal(await nbRdvARepondre(db, act(p1.id)), 1);
  assert.equal((await creerRdv(db, mgr, { ...base, creneaux: [cr[0]] }, maintenant)).ok, false, "organisateur déjà pris sur ce créneau");
  // choix exclusifs (individuel)
  const c0 = l!.actifs[0].id, c1 = l!.actifs[1].id;
  // les créneaux sont dans le futur réel ? On force l'horloge en vérifiant sur des créneaux futurs par rapport à aujourd'hui
  assert.ok((await choisirCreneau(db, act(p1.id), id, c0, "", maintenant)).ok);
  {
    assert.equal((await choisirCreneau(db, act(p2.id), id, c0, "", maintenant)).ok, false, "créneau déjà pris");
    assert.ok((await choisirCreneau(db, act(p2.id), id, c1, "", maintenant)).ok);
    assert.equal((await lireRdv(db, mgr, id))!.rdv.statut, "a_valider");
    assert.equal((await validerRdv(db, act(p1.id), id)).ok, false);
    assert.ok((await validerRdv(db, mgr, id)).ok);
    l = await lireRdv(db, mgr, id); assert.equal(l!.rdv.statut, "confirme");
    const debut = versHeureParis(l!.actifs[0].debut).slice(0, 10);
    const ev = await evenementsRdv(db, act(p1.id), debut, debut);
    assert.ok(ev.some((e) => e.categorie === "rendezvous" && !e.attente && e.lien === `/rendez-vous/${id}`), "dans le calendrier du participant");
    assert.ok((await evenementsRdv(db, mgr, debut, debut)).some((e) => !e.attente), "dans le calendrier du manager");
  }
  // modification
  assert.equal((await modifierRdv(db, mgr, id, { modalite: "sur_place", lieu: "" })).ok, false, "lieu obligatoire sur place");
  assert.ok((await modifierRdv(db, mgr, id, { modalite: "sur_place", lieu: "Salle 2" })).ok);
  assert.equal((await lireRdv(db, mgr, id))!.rdv.lienVisio, null);
  const notifs = async (idc: number) => (await db.select().from(schema.notifications).where(eq(schema.notifications.idUtilisateur, act(idc).idUtilisateur))).map((n) => n.titre);
  assert.ok((await notifs(p1.id)).some((t) => /modifié/.test(t)));
  // report
  const nouveaux = sug.slice(3, 5).map((c) => c.debut);
  assert.ok((await reporterRdv(db, mgr, id, nouveaux, "Indisponibilité", maintenant)).ok);
  l = await lireRdv(db, mgr, id);
  assert.equal(l!.actifs.length, 2); assert.equal(l!.creneaux.length, 5, "anciens créneaux conservés");
  assert.ok(l!.participants.every((p) => p.p.statut === "invite")); assert.equal(l!.rdv.statut, "en_attente");
  // suppression
  assert.equal((await annulerRdv(db, mgr, id, "")).ok, false);
  assert.ok((await annulerRdv(db, mgr, id, "Réunion annulée")).ok);
  assert.ok((await notifs(p2.id)).some((t) => /annulé/.test(t)));
  assert.equal((await choisirCreneau(db, act(p1.id), id, l!.actifs[0].id, "", maintenant)).ok, false);
  assert.equal(await nbRdvARepondre(db, act(p1.id)), 0);
  // rendez-vous commun : vote puis validation par l'organisateur
  const rc = await creerRdv(db, mgr, { ...base, titre: "Réunion d'équipe", mode: "collectif", modalite: "sur_place", lieu: "Salle 1", creneaux: sug.slice(5, 7).map((c) => c.debut) }, maintenant);
  assert.ok(rc.ok);
});

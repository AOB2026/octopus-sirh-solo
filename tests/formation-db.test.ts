import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, and, isNotNull } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import {
  ajouterMois, etatHabilitation, estConcerne, peutAnnuler, placesRestantes, statutSession, ecartsCompetences, validerFormation, joursEntre,
} from "../src/lib/formation";
import {
  alertesHabilitations, annulerInscription, bilanFormation, creerFormation, creerHabilitation, creerSession, deciderManager, deciderRH, demanderInscription,
  enregistrerObtention, listerCatalogue, tableauHabilitations, type Acteur,
} from "../src/lib/formation-db";
import type { Db } from "../src/db/connect";

const REF = "2026-11-08";

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  return db;
}
async function acteur(db: Db, idCollab: number): Promise<Acteur> {
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, idCollab));
  return { idUtilisateur: u.id, idCollaborateur: idCollab, role: u.role as Acteur["role"] };
}
async function rh(db: Db): Promise<Acteur> {
  const [u] = await db.select().from(schema.utilisateurs).where(and(eq(schema.utilisateurs.role, "RH_ADMIN"), isNotNull(schema.utilisateurs.idCollaborateur)));
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: "RH_ADMIN" };
}
/** Un collaborateur actif avec manager, et son manager (rôle MANAGER). */
async function equipe(db: Db) {
  const l = await db.select().from(schema.collaborateurs);
  const c = l.find((x) => x.idManager !== null && x.statut !== "sorti" && l.find((m) => m.idCollaborateur === x.idManager))!;
  return { c, m: l.find((m) => m.idCollaborateur === c.idManager)! };
}
const formation = { intitule: "Test sécurité", objectifs: "x", dureeHeures: 7, coutUnitaire: 300, organisme: "Org", typeFormation: "présentiel", domaine: "Sécurité", statut: "Planifiée" };

test("règles pures : dates, états, places, annulation", () => {
  assert.equal(ajouterMois("2026-01-31", 1), "2026-02-28");
  assert.equal(ajouterMois("2026-11-08", 12), "2027-11-08");
  assert.equal(etatHabilitation(null, REF).etat, "manquante");
  assert.equal(etatHabilitation("2026-11-07", REF).etat, "expiree");
  assert.equal(etatHabilitation("2027-02-06", REF).etat, "a_renouveler"); // 90 jours
  assert.equal(etatHabilitation("2027-02-07", REF).etat, "valide");
  assert.equal(placesRestantes(10, 12), 0);
  assert.equal(peutAnnuler("2026-11-15", REF), true);
  assert.equal(peutAnnuler("2026-11-14", REF), false);
  assert.equal(statutSession("2026-11-01", "2026-11-09", REF), "en cours");
  assert.equal(joursEntre("2026-11-08", "2026-11-10"), 2);
  assert.equal(estConcerne({ services: null, postes: null }, { codeService: "X", intitulePoste: "Y" }), true);
  assert.equal(estConcerne({ services: "SRV1", postes: null }, { codeService: "SRV2", intitulePoste: "Y" }), false);
  assert.equal(estConcerne({ services: null, postes: "chauffeur" }, { codeService: "S", intitulePoste: "Chauffeur PL" }), true);
  assert.ok(validerFormation({ ...formation, dureeHeures: 0 }));
  assert.equal(validerFormation(formation), null);
  const e = ecartsCompetences("Excel; Sécurité incendie", [{ intitule: "Sécurité incendie", domaine: "Sécurité", objectifs: null }]);
  assert.ok(Array.isArray(e.couvertes) && Array.isArray(e.ecarts));
});

test("catalogue : création réservée aux RH, filtres", async () => {
  const db = await base();
  const { c } = await equipe(db);
  assert.equal((await creerFormation(db, await acteur(db, c.idCollaborateur), formation)).ok, false);
  const r = await creerFormation(db, await rh(db), formation);
  assert.equal(r.ok, true);
  assert.equal((await listerCatalogue(db, { domaine: "Sécurité" })).length, 1);
  assert.equal((await listerCatalogue(db, { domaine: "Langues" })).length, 0);
});

test("inscription en deux étapes, refus avec motif, places et annulation à 7 jours", async () => {
  const db = await base();
  const admin = await rh(db), { c, m } = await equipe(db);
  const f = await creerFormation(db, admin, formation); assert.ok(f.ok);
  const s = await creerSession(db, admin, { idFormation: f.id, dateDebut: "2026-12-01", dateFin: "2026-12-02", places: 1 }); assert.ok(s.ok);
  const moi = await acteur(db, c.idCollaborateur), mgr = await acteur(db, m.idCollaborateur);

  const i = await demanderInscription(db, moi, { idSession: s.id, idCollaborateur: c.idCollaborateur }, REF);
  assert.ok(i.ok); assert.equal(i.statut, "en_attente_manager");
  // doublon
  assert.equal((await demanderInscription(db, moi, { idSession: s.id, idCollaborateur: c.idCollaborateur }, REF)).ok, false);
  // l'intéressé ne peut pas se valider lui-même ; le RH ne peut pas confirmer avant le manager
  assert.equal((await deciderManager(db, moi, i.id, "valider")).ok, false);
  assert.equal((await deciderRH(db, admin, i.id, "confirmer")).ok, false);
  // refus sans motif impossible
  assert.equal((await deciderManager(db, mgr, i.id, "refuser", "")).ok, false);
  assert.equal((await deciderManager(db, mgr, i.id, "valider")).ok, true);
  assert.equal((await deciderRH(db, admin, i.id, "confirmer")).ok, true);

  // session complète (1 place)
  const autre = (await db.select().from(schema.collaborateurs)).find((x) => x.idCollaborateur !== c.idCollaborateur && x.statut !== "sorti")!;
  const rej = await demanderInscription(db, admin, { idSession: s.id, idCollaborateur: autre.idCollaborateur }, REF);
  assert.equal(rej.ok, false);

  // annulation : motif obligatoire, autorisée jusqu'à 7 jours avant
  assert.equal((await annulerInscription(db, moi, i.id, "", REF)).ok, false);
  assert.equal((await annulerInscription(db, moi, i.id, "Indisponible", "2026-11-30")).ok, false);
  assert.equal((await annulerInscription(db, moi, i.id, "Indisponible", REF)).ok, true);
  // la place est libérée
  assert.equal((await demanderInscription(db, admin, { idSession: s.id, idCollaborateur: autre.idCollaborateur }, REF)).ok, true);
});

test("inscription directe par les RH, par le manager, session passée refusée", async () => {
  const db = await base();
  const admin = await rh(db), { c, m } = await equipe(db);
  const f = await creerFormation(db, admin, formation); assert.ok(f.ok);
  const s = await creerSession(db, admin, { idFormation: f.id, dateDebut: "2026-12-10", dateFin: "2026-12-10", places: 5 }); assert.ok(s.ok);
  const passee = await creerSession(db, admin, { idFormation: f.id, dateDebut: "2026-10-01", dateFin: "2026-10-01", places: 5 }); assert.ok(passee.ok);
  const mgr = await acteur(db, m.idCollaborateur);
  const viaMgr = await demanderInscription(db, mgr, { idSession: s.id, idCollaborateur: c.idCollaborateur }, REF);
  assert.ok(viaMgr.ok); assert.equal(viaMgr.statut, "validee_manager");
  const autre = (await db.select().from(schema.collaborateurs)).find((x) => x.idCollaborateur !== c.idCollaborateur && x.idManager !== m.idCollaborateur && x.idCollaborateur !== m.idCollaborateur && x.statut !== "sorti")!;
  const direct = await demanderInscription(db, admin, { idSession: s.id, idCollaborateur: autre.idCollaborateur }, REF);
  assert.ok(direct.ok); assert.equal(direct.statut, "confirmee");
  // un manager ne peut pas inscrire quelqu'un hors de son équipe
  assert.equal((await demanderInscription(db, mgr, { idSession: s.id, idCollaborateur: autre.idCollaborateur }, REF)).ok, false);
  assert.equal((await demanderInscription(db, admin, { idSession: passee.id, idCollaborateur: c.idCollaborateur }, REF)).ok, false);
});

test("habilitations : états, droits de saisie, alertes", async () => {
  const db = await base();
  const admin = await rh(db), { c, m } = await equipe(db);
  const h = await creerHabilitation(db, admin, { nom: "Secourisme", dureeValiditeMois: 24 }); assert.ok(h.ok);
  const moi = await acteur(db, c.idCollaborateur), mgr = await acteur(db, m.idCollaborateur);
  // un collaborateur ne saisit pas sa propre obtention
  assert.equal((await enregistrerObtention(db, moi, { idHabilitation: h.id, idCollaborateur: c.idCollaborateur, dateObtention: "2026-01-10" }, REF)).ok, false);
  // pas de date future
  assert.equal((await enregistrerObtention(db, admin, { idHabilitation: h.id, idCollaborateur: c.idCollaborateur, dateObtention: "2027-01-10" }, REF)).ok, false);
  const ok = await enregistrerObtention(db, mgr, { idHabilitation: h.id, idCollaborateur: c.idCollaborateur, dateObtention: "2024-12-01" }, REF);
  assert.ok(ok.ok); assert.equal(ok.dateExpiration, "2026-12-01");
  const t = await tableauHabilitations(db, admin, REF, { idHabilitation: h.id });
  const ligne = t.find((x) => x.idCollaborateur === c.idCollaborateur)!;
  assert.equal(ligne.etat, "a_renouveler");
  assert.ok(t.some((x) => x.etat === "manquante"));
  const al = await alertesHabilitations(db, admin, REF);
  assert.ok(JSON.stringify(al).length > 2);
});

test("bilan annuel : seules les inscriptions confirmées comptent, accès RH", async () => {
  const db = await base();
  const admin = await rh(db), { c, m } = await equipe(db);
  const f = await creerFormation(db, admin, formation); assert.ok(f.ok);
  const s = await creerSession(db, admin, { idFormation: f.id, dateDebut: "2026-03-01", dateFin: "2026-03-02", places: 5 }); assert.ok(s.ok);
  const i = await demanderInscription(db, admin, { idSession: s.id, idCollaborateur: c.idCollaborateur }, "2026-02-01"); assert.ok(i.ok);
  const b = await bilanFormation(db, admin, 2026, REF);
  assert.ok(b && b.inscriptions === 1 && b.heures === 7 && b.budget === 300);
  assert.equal(await bilanFormation(db, await acteur(db, m.idCollaborateur), 2026, REF), null);
});

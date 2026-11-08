import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, and, isNotNull } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { adequation, dansLaFenetre, etapeSuivante, heureValide, validerCandidat, validerOffre } from "../src/lib/recrutement";
import {
  ajouterCandidat, ajouterNote, basculerTache, candidatsPipeline, changerStatutOffre, cloturerEntretien, creerOffre, deplacerCandidat, entretiensAVenir, getCandidat,
  listerOffres, planifierEntretien, statistiquesRecrutement, type Acteur,
} from "../src/lib/recrutement-db";
import { chargerDemoRecrutement } from "../src/lib/demo/recrutement";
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
async function deuxManagers(db: Db) {
  const l = (await db.select().from(schema.collaborateurs)).filter((c) => c.profilAcces === "MANAGER" && c.statut !== "sorti");
  return { m1: l[0], m2: l[1] };
}
const offreType = { intitule: "Gestionnaire de paie", codeService: "RH", typeContrat: "CDI", nbPostes: 1, description: "Paie", competences: "Paie | DSN | Excel" };

/** Une offre publiée, rattachée à m1, avec un candidat. */
async function scenario() {
  const db = await base();
  const admin = await rh(db); const { m1, m2 } = await deuxManagers(db);
  const o = await creerOffre(db, admin, { ...offreType, idManager: m1.idCollaborateur }); assert.ok(o.ok);
  assert.equal((await changerStatutOffre(db, admin, o.id, "Publiée", "2026-10-01")).ok, true);
  const c = await ajouterCandidat(db, admin, { idOffre: o.id, prenom: "Lina", nom: "Moreau", email: "lina@exemple.fr", source: "LinkedIn", competences: "paie, DSN" }); assert.ok(c.ok);
  return { db, admin, idOffre: o.id, idCandidat: c.id, mgr: await acteur(db, m1.idCollaborateur), autre: await acteur(db, m2.idCollaborateur), m1, m2 };
}

test("règles pures : étapes, adéquation, validations, fenêtre de rappel", () => {
  assert.equal(etapeSuivante("nouveau"), "preselectionne");
  assert.equal(etapeSuivante("offre_envoyee"), "integre");
  assert.equal(etapeSuivante("integre"), null);
  assert.equal(etapeSuivante("refuse"), null);
  const a = adequation("Paie | DSN | Excel | Droit social", "paie, Excel");
  assert.deepEqual(a.couvertes, ["Paie", "Excel"]); assert.equal(a.score, 50);
  assert.equal(adequation("", "x").score, null);
  assert.ok(validerOffre({ ...offreType, nbPostes: 0 })); assert.equal(validerOffre(offreType), null);
  assert.ok(validerCandidat({ prenom: "A", nom: "B", email: "pas-un-mail" }));
  assert.ok(validerCandidat({ prenom: "A", nom: "B", cvUrl: "javascript:alert(1)" }));
  assert.equal(validerCandidat({ prenom: "A", nom: "B", cvUrl: "https://exemple.fr/cv.pdf" }), null);
  assert.equal(heureValide("09:30"), true); assert.equal(heureValide("24:00"), false);
  assert.equal(dansLaFenetre("2026-11-15", REF), true); assert.equal(dansLaFenetre("2026-11-16", REF), false); assert.equal(dansLaFenetre("2026-11-07", REF), false);
});

test("offres : création et publication réservées aux RH, conditions de publication", async () => {
  const db = await base();
  const admin = await rh(db); const { m1 } = await deuxManagers(db);
  const mgr = await acteur(db, m1.idCollaborateur);
  assert.equal((await creerOffre(db, mgr, { ...offreType, idManager: m1.idCollaborateur })).ok, false);
  const sansManager = await creerOffre(db, admin, { ...offreType, idManager: null }); assert.ok(sansManager.ok);
  assert.equal((await changerStatutOffre(db, admin, sansManager.id, "Publiée", REF)).ok, false); // pas de manager
  const sansDesc = await creerOffre(db, admin, { ...offreType, description: "", idManager: m1.idCollaborateur }); assert.ok(sansDesc.ok);
  assert.equal((await changerStatutOffre(db, admin, sansDesc.id, "Publiée", REF)).ok, false); // pas de description
  const ok = await creerOffre(db, admin, { ...offreType, idManager: m1.idCollaborateur }); assert.ok(ok.ok);
  assert.equal((await changerStatutOffre(db, mgr, ok.id, "Publiée", REF)).ok, false);
  assert.equal((await changerStatutOffre(db, admin, ok.id, "Publiée", REF)).ok, true);
  assert.equal((await changerStatutOffre(db, admin, ok.id, "Publiée", REF)).ok, false); // déjà publiée
  assert.equal((await listerOffres(db, mgr)).length, 2); // ses offres uniquement
  assert.equal((await listerOffres(db, await acteur(db, 1001))).length, 0);
});

test("candidats : offre publiée obligatoire, doublon d'e-mail, périmètre du manager", async () => {
  const { db, admin, idOffre, idCandidat, mgr, autre } = await scenario();
  assert.equal((await ajouterCandidat(db, admin, { idOffre, prenom: "X", nom: "Y", email: "LINA@exemple.fr", source: "Indeed" })).ok, false);
  const brouillon = await creerOffre(db, admin, { ...offreType, idManager: mgr.idCollaborateur }); assert.ok(brouillon.ok);
  assert.equal((await ajouterCandidat(db, admin, { idOffre: brouillon.id, prenom: "X", nom: "Y", source: "Indeed" })).ok, false);
  assert.equal((await ajouterCandidat(db, mgr, { idOffre, prenom: "X", nom: "Y", source: "Indeed" })).ok, false);
  assert.ok(await getCandidat(db, mgr, idCandidat));
  assert.equal(await getCandidat(db, autre, idCandidat), null); // un autre manager ne voit pas le dossier
  assert.equal((await ajouterNote(db, autre, idCandidat, "Je ne devrais pas pouvoir")).ok, false);
  assert.equal((await ajouterNote(db, mgr, idCandidat, "Bon profil.")).ok, true);
  assert.equal((await candidatsPipeline(db, autre)).length, 0);
});

test("parcours complet : étapes dans l'ordre, droits, entretien réalisé, intégration et clôture de l'offre", async () => {
  const { db, admin, idOffre, idCandidat, mgr, m1 } = await scenario();
  // pas de saut d'étape
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "offre_envoyee", REF)).ok, false);
  assert.equal((await deplacerCandidat(db, mgr, idCandidat, "preselectionne", REF)).ok, true); // le manager peut présélectionner
  // planification : date passée, heure invalide, créneau
  const base_ = { idCandidat, idInterviewer: m1.idCollaborateur, dateEntretien: "2026-11-12", heure: "10:00" };
  assert.equal((await planifierEntretien(db, mgr, { ...base_, dateEntretien: "2026-11-01" }, REF)).ok, false);
  assert.equal((await planifierEntretien(db, mgr, { ...base_, heure: "25:00" }, REF)).ok, false);
  const e = await planifierEntretien(db, mgr, base_, REF); assert.ok(e.ok);
  assert.equal((await getCandidat(db, admin, idCandidat))!.c.etape, "entretien_planifie");
  // l'offre ne part pas sans entretien réalisé
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "offre_envoyee", REF)).ok, false);
  assert.equal((await cloturerEntretien(db, mgr, e.id, "realise")).ok, true);
  // le manager ne peut pas envoyer l'offre (réservé RH)
  assert.equal((await deplacerCandidat(db, mgr, idCandidat, "offre_envoyee", REF)).ok, false);
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "offre_envoyee", REF)).ok, true);
  // intégration : date d'arrivée obligatoire et non passée
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "integre", REF, {})).ok, false);
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "integre", REF, { dateIntegration: "2026-11-01" })).ok, false);
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "integre", REF, { dateIntegration: "2026-12-01" })).ok, true);
  const f = (await getCandidat(db, admin, idCandidat))!;
  assert.equal(f.c.etape, "integre"); assert.ok(f.taches.length >= 8); assert.ok(f.historique.length >= 5);
  // le seul poste est pourvu : l'offre est clôturée automatiquement
  assert.equal(f.o.statut, "Pourvue" === f.o.statut ? "Pourvue" : (await listerOffres(db, admin)).find((x) => x.o.id === idOffre)!.o.statut);
  assert.equal((await listerOffres(db, admin)).find((x) => x.o.id === idOffre)!.o.statut, "Pourvue");
  // checklist
  assert.equal((await basculerTache(db, mgr, f.taches[0].id, true, REF)).ok, true);
  assert.equal((await basculerTache(db, await acteur(db, 1001), f.taches[0].id, false, REF)).ok, false);
  // dossier clôturé : plus de mouvement
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "refuse", REF, { motif: "test" })).ok, false);
});

test("refus : motif obligatoire, entretiens annulés ; annulation d'offre avec dossiers actifs refusée", async () => {
  const { db, admin, idOffre, idCandidat, mgr, m1 } = await scenario();
  assert.equal((await changerStatutOffre(db, admin, idOffre, "Annulée", REF)).ok, false); // candidat actif
  await deplacerCandidat(db, admin, idCandidat, "preselectionne", REF);
  const e = await planifierEntretien(db, admin, { idCandidat, idInterviewer: m1.idCollaborateur, dateEntretien: "2026-11-10", heure: "14:00" }, REF); assert.ok(e.ok);
  // même créneau pour le même interlocuteur : refusé
  const c2 = await ajouterCandidat(db, admin, { idOffre, prenom: "Hugo", nom: "Lambert", source: "Indeed" }); assert.ok(c2.ok);
  await deplacerCandidat(db, admin, c2.id, "preselectionne", REF);
  assert.equal((await planifierEntretien(db, admin, { idCandidat: c2.id, idInterviewer: m1.idCollaborateur, dateEntretien: "2026-11-10", heure: "14:00" }, REF)).ok, false);
  assert.equal((await entretiensAVenir(db, mgr, REF)).length, 1);
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "refuse", REF, { motif: "" })).ok, false);
  assert.equal((await deplacerCandidat(db, admin, idCandidat, "refuse", REF, { motif: "Profil insuffisant" })).ok, true);
  assert.equal((await entretiensAVenir(db, mgr, REF)).length, 0); // entretien annulé avec le refus
  assert.equal((await getCandidat(db, admin, idCandidat))!.c.motifRefus, "Profil insuffisant");
  // annulation d'entretien : retour à « présélectionné »
  const e2 = await planifierEntretien(db, admin, { idCandidat: c2.id, idInterviewer: m1.idCollaborateur, dateEntretien: "2026-11-11", heure: "09:00" }, REF); assert.ok(e2.ok);
  assert.equal((await cloturerEntretien(db, admin, e2.id, "annule")).ok, true);
  assert.equal((await getCandidat(db, admin, c2.id))!.c.etape, "preselectionne");
  await deplacerCandidat(db, admin, c2.id, "refuse", REF, { motif: "Désistement" });
  assert.equal((await changerStatutOffre(db, admin, idOffre, "Annulée", REF)).ok, true);
});

test("statistiques et données de démonstration", async () => {
  const db = await base();
  const admin = await rh(db);
  assert.equal((await chargerDemoRecrutement(db, REF)).charge, true);
  assert.equal((await chargerDemoRecrutement(db, REF)).charge, false); // idempotent
  const st = await statistiquesRecrutement(db, admin, REF);
  assert.ok(st.candidats >= 15 && st.integres >= 2 && st.offresPubliees === 3);
  assert.ok(st.delaiMoyen !== null && st.delaiMoyen > 0);
  assert.ok(st.tauxConversion > 0 && st.tauxConversion < 100);
  assert.equal(st.entonnoir[0].n, st.candidats);
  assert.ok((await entretiensAVenir(db, admin, REF)).length >= 1);
  // un manager ne voit que ses offres
  const [off] = await db.select().from(schema.offres).where(eq(schema.offres.statut, "Publiée"));
  const mgr = await acteur(db, off.idManager!);
  const stMgr = await statistiquesRecrutement(db, mgr, REF);
  assert.ok(stMgr.candidats < st.candidats);
});

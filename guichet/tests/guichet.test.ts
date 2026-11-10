import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/db/schema";
import { MIGRATIONS, type Db } from "../src/db/connect";
import { actionsPossibles, apresRobot, echeance, numeroTicket, verifierDonneesCycle, type DonneesCycle } from "../src/lib/tickets";
import { agir, commenter, creerTicket, enregistrerConnexion, enregistrerPassage, enregistrerRapport, derniersPassages, getReglages, indicateurs, lireTicket, listerTickets, setReglages, tachesRobot } from "../src/lib/tickets-db";
import { passage, rapportCycle, configDepuisEnv, type Rapport } from "../robot/robot";

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, MIGRATIONS);
  const rh = await enregistrerConnexion(db, { idUtilisateur: 1, idCollaborateur: 1012, email: "rh@x.fr", role: "RH_ADMIN", prenom: "Marie", nom: "Durand", service: "RH" });
  const mgr = await enregistrerConnexion(db, { idUtilisateur: 2, idCollaborateur: 1001, email: "m@x.fr", role: "MANAGER", prenom: "Alain", nom: "François", service: "VENTES" });
  const col = await enregistrerConnexion(db, { idUtilisateur: 3, idCollaborateur: 1004, email: "c@x.fr", role: "COLLABORATEUR", prenom: "Julie", nom: "Noël", service: "VENTES" });
  return { db, rh, mgr, col };
}
const cycle = (x: Partial<DonneesCycle> = {}): DonneesCycle => ({ collaborateurs: [{ id: 1004, nom: "Julie Noël" }], codeCycle: "MATIN-35", libelleCycle: "Équipe du matin 35 h", dateEffet: "2026-12-01", motif: "Réorganisation de l'équipe", ...x });
const ok = <T extends { ok: boolean }>(r: T) => { assert.equal(r.ok, true, JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
const err = (r: { ok: boolean }) => (r as unknown as { erreur: string }).erreur;

test("règles pures : numéro, échéance, forme de la demande, actions, suites du robot", () => {
  assert.equal(numeroTicket(2026, 7), "GRH-2026-0007");
  assert.equal(echeance("2026-11-12", 2), "2026-11-16"); // jeudi + 2 jours ouvrés = lundi
  assert.equal(verifierDonneesCycle(cycle()), null);
  assert.match(verifierDonneesCycle(cycle({ collaborateurs: [] }))!, /au moins un/);
  assert.match(verifierDonneesCycle(cycle({ dateEffet: "demain" }))!, /date d'effet/);
  assert.match(verifierDonneesCycle(cycle({ motif: " " }))!, /motif/);
  assert.deepEqual(actionsPossibles({ role: "RH_ADMIN", estDemandeur: false, type: "cycle_horaire", statut: "a_valider" }), ["valider", "rejeter"]);
  assert.deepEqual(actionsPossibles({ role: "RH_ADMIN", estDemandeur: false, type: "cycle_horaire", statut: "a_executer" }), []);
  assert.deepEqual(actionsPossibles({ role: "MANAGER", estDemandeur: true, type: "cycle_horaire", statut: "a_completer" }), ["corriger", "annuler"]);
  assert.deepEqual(actionsPossibles({ role: "MANAGER", estDemandeur: false, type: "cycle_horaire", statut: "nouveau" }), []);
  assert.deepEqual(actionsPossibles({ role: "RH_ADMIN", estDemandeur: false, type: "question_paie", statut: "nouveau" }), ["prendre", "clore", "rejeter"]);
  assert.deepEqual(actionsPossibles({ role: "RH_ADMIN", estDemandeur: true, type: "cycle_horaire", statut: "traite" }), []);
  assert.deepEqual(apresRobot("nouveau", { phase: "controle", issue: "ok" }, "supervise", 0), { statut: "a_valider", tentatives: 0 });
  assert.deepEqual(apresRobot("nouveau", { phase: "controle", issue: "ok" }, "automatique", 0), { statut: "a_executer", tentatives: 0 });
  assert.deepEqual(apresRobot("nouveau", { phase: "controle", issue: "refus" }, "automatique", 2), { statut: "a_completer", tentatives: 0 });
  assert.deepEqual(apresRobot("a_executer", { phase: "execution", issue: "ok" }, "supervise", 0), { statut: "traite", tentatives: 0 });
  assert.deepEqual(apresRobot("a_executer", { phase: "execution", issue: "erreur_technique" }, "supervise", 1), { statut: "a_executer", tentatives: 2 });
  assert.deepEqual(apresRobot("a_executer", { phase: "execution", issue: "erreur_technique" }, "supervise", 4), { statut: "echec", tentatives: 5 });
  assert.equal(apresRobot("a_valider", { phase: "execution", issue: "ok" }, "supervise", 0), null); // jamais d'exécution sans validation
  assert.equal(apresRobot("traite", { phase: "controle", issue: "ok" }, "supervise", 0), null);
});

test("création : droits par type, contrôles, numérotation, cloisonnement des demandes", async () => {
  const { db, rh, mgr, col } = await base();
  assert.match(err(await creerTicket(db, col, { type: "cycle_horaire", donneesCycle: cycle() })), /réservé/);
  assert.match(err(await creerTicket(db, mgr, { type: "inconnu" })), /inconnu/);
  assert.match(err(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle({ codeCycle: "" }) })), /cycle/);
  assert.match(err(await creerTicket(db, col, { type: "question_paie", titre: "", description: "Ma prime de novembre" })), /objet/);
  assert.match(err(await creerTicket(db, col, { type: "donnees_personnelles", titre: "RIB", description: "Nouveau compte FR76 3000 6000 0112 3456 7890 189" })), /IBAN/);
  const a = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle() }));
  const b = ok(await creerTicket(db, col, { type: "question_paie", titre: "Prime", description: "Je ne vois pas ma prime de novembre." }));
  assert.match(a.numero, /^GRH-\d{4}-0001$/); assert.match(b.numero, /-0002$/);
  assert.equal((await listerTickets(db, rh)).length, 2);
  assert.equal((await listerTickets(db, mgr)).length, 1);
  assert.equal(await lireTicket(db, col, a.numero), null); // la demande d'un autre est introuvable
  assert.match((await lireTicket(db, mgr, a.numero))!.ticket.titre, /Cycle MATIN-35 pour Julie Noël au 01\/12\/2026/);
  assert.equal(err(await commenter(db, col, a.numero, "coucou")), "Demande introuvable.");
  ok(await commenter(db, mgr, a.numero, "Besoin urgent pour l'inventaire."));
});

test("demande manuelle : prise en charge, réponse obligatoire, clôture", async () => {
  const { db, rh, col } = await base();
  const t = ok(await creerTicket(db, col, { type: "attestation", titre: "Attestation employeur", description: "Pour mon dossier de logement." }));
  assert.equal(err(await agir(db, col, t.numero, "prendre")), "Cette action n'est pas possible dans l'état actuel de la demande.");
  ok(await agir(db, rh, t.numero, "prendre"));
  assert.match(err(await agir(db, rh, t.numero, "clore", { texte: "" })), /réponse/);
  ok(await agir(db, rh, t.numero, "clore", { texte: "Attestation déposée dans votre dossier." }));
  const lu = (await lireTicket(db, col, t.numero))!;
  assert.equal(lu.ticket.statut, "traite"); assert.equal(lu.ticket.traitePar, "humain"); assert.deepEqual(lu.actions, []);
  assert.equal((await tachesRobot(db)).taches.length, 0); // le robot ne voit jamais les demandes manuelles
});

test("cycle horaire en mode supervisé : contrôle, validation RH, exécution ; comptes rendus hors séquence ignorés", async () => {
  const { db, rh, mgr } = await base();
  const t = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle() }));
  assert.deepEqual((await tachesRobot(db)).taches.map((x) => x.phase), ["controle"]);
  const R = (x: Partial<Rapport>): Rapport => ({ phase: "controle", issue: "ok", resume: "Aucun obstacle.", details: [], alertes: [], ...x });
  // une exécution avant validation est ignorée
  assert.equal(ok(await enregistrerRapport(db, t.numero, R({ phase: "execution" }))).ignore, true);
  assert.equal(ok(await enregistrerRapport(db, t.numero, R({}))).statut, "a_valider");
  assert.equal((await tachesRobot(db)).taches.length, 0); // le robot attend la validation
  assert.equal(err(await agir(db, mgr, t.numero, "valider")), "Cette action n'est pas possible dans l'état actuel de la demande.");
  ok(await agir(db, rh, t.numero, "valider"));
  assert.deepEqual((await tachesRobot(db)).taches.map((x) => x.phase), ["execution"]);
  assert.equal(err(await agir(db, rh, t.numero, "rejeter", { texte: "trop tard" })), "Cette action n'est pas possible dans l'état actuel de la demande.");
  assert.equal(ok(await enregistrerRapport(db, t.numero, R({ phase: "execution", resume: "Équipe du matin pour 1 personne." }))).statut, "traite");
  assert.equal(ok(await enregistrerRapport(db, t.numero, R({ phase: "execution" }))).ignore, true); // rejoué : sans effet
  const lu = (await lireTicket(db, mgr, t.numero))!;
  assert.equal(lu.ticket.traitePar, "robot"); assert.ok(lu.ticket.clotureLe);
  assert.deepEqual(lu.fil.map((e) => e.type), ["creation", "robot_controle", "valider", "robot_execution"]);
  assert.equal(err(await enregistrerRapport(db, "GRH-0000-0000", R({}))), "Ticket inconnu.");
});

test("refus du SIRH : retour au demandeur, correction, nouveau contrôle ; pannes : essais puis reprise manuelle", async () => {
  const { db, rh, mgr } = await base();
  const t = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle() }));
  ok(await enregistrerRapport(db, t.numero, { phase: "controle", issue: "refus", resume: "1 personne sur 1 en anomalie.", details: ["Julie Noël : un avenant est nécessaire"], alertes: [] }));
  let lu = (await lireTicket(db, mgr, t.numero))!;
  assert.equal(lu.ticket.statut, "a_completer"); assert.deepEqual(lu.actions, ["corriger", "annuler"]);
  assert.match(err(await agir(db, mgr, t.numero, "corriger", { donneesCycle: cycle({ dateEffet: "" }) })), /date d'effet/);
  ok(await agir(db, mgr, t.numero, "corriger", { donneesCycle: cycle({ codeCycle: "TP80-4J" }) }));
  lu = (await lireTicket(db, mgr, t.numero))!;
  assert.equal(lu.ticket.statut, "nouveau"); assert.match(lu.ticket.titre, /TP80-4J/); assert.equal(lu.ticket.rapportRobot, null);
  // pannes répétées
  for (let i = 1; i <= 4; i++) assert.equal(ok(await enregistrerRapport(db, t.numero, { phase: "controle", issue: "erreur_technique", resume: "service injoignable", details: [], alertes: [] })).statut, "nouveau");
  assert.equal(ok(await enregistrerRapport(db, t.numero, { phase: "controle", issue: "erreur_technique", resume: "service injoignable", details: [], alertes: [] })).statut, "echec");
  assert.deepEqual((await lireTicket(db, rh, t.numero))!.actions, ["relancer", "clore_manuellement", "rejeter"]);
  ok(await agir(db, rh, t.numero, "clore_manuellement", { texte: "Saisi directement dans le SIRH." }));
  assert.equal((await lireTicket(db, rh, t.numero))!.ticket.traitePar, "humain");
  // annulation par le demandeur
  const u = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle() }));
  ok(await agir(db, mgr, u.numero, "annuler"));
  assert.equal((await tachesRobot(db)).taches.length, 0);
});

test("réglages et indicateurs : pause du robot, mode automatique, gain de temps", async () => {
  const { db, rh, mgr } = await base();
  assert.equal((await setReglages(db, mgr, { robotActif: false, modeCycle: "automatique", minutesParChangement: 6 })).ok, false);
  assert.equal(await indicateurs(db, mgr), null);
  ok(await setReglages(db, rh, { robotActif: false, modeCycle: "automatique", minutesParChangement: 10 }));
  const t = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle({ collaborateurs: [{ id: 1, nom: "A" }, { id: 2, nom: "B" }, { id: 3, nom: "C" }] }) }));
  assert.deepEqual(await tachesRobot(db), { actif: false, mode: "automatique", taches: [] });
  ok(await setReglages(db, rh, { ...(await getReglages(db)), robotActif: true }));
  assert.equal(ok(await enregistrerRapport(db, t.numero, { phase: "controle", issue: "ok", resume: "", details: [], alertes: [] })).statut, "a_executer"); // pas de validation en mode automatique
  ok(await enregistrerRapport(db, t.numero, { phase: "execution", issue: "ok", resume: "", details: [], alertes: [] }));
  const i = (await indicateurs(db, rh))!;
  assert.equal(i.traitesRobot, 1); assert.equal(i.changementsRobot, 3); assert.equal(i.minutesGagnees, 30); assert.equal(i.tauxAutomatisation, 100);
  await enregistrerPassage(db, { debut: new Date().toISOString(), dureeMs: 10, vus: 0, controles: 0, executes: 0, refus: 0, erreurs: 0, message: null });
  await enregistrerPassage(db, { debut: new Date().toISOString(), dureeMs: 10, vus: 0, controles: 0, executes: 0, refus: 0, erreurs: 0, message: null });
  assert.equal((await derniersPassages(db)).length, 1); // les passages à vide ne s'accumulent pas
});

test("robot : enchaîne contrôle et exécution par les points d'entrée, traduit les refus, supporte les pannes", async () => {
  const { db, rh, mgr } = await base();
  ok(await setReglages(db, rh, { robotActif: true, modeCycle: "automatique", minutesParChangement: 6 }));
  const bon = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle() }));
  const mauvais = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle({ collaborateurs: [{ id: 2000, nom: "Paul Partiel" }] }) }));
  const appelsSirh: { reference: string; simulation: boolean }[] = [];
  let sirhEnPanne = false;
  // Faux réseau : le « Guichet » est branché sur la base de test, le « SIRH » est simulé.
  const faux = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url), corps = init?.body ? JSON.parse(String(init.body)) : null;
    const rep = (j: unknown, status = 200) => new Response(JSON.stringify(j), { status, headers: { "content-type": "application/json" } });
    if ((init?.headers as Record<string, string>).authorization !== "Bearer " + (u.startsWith("http://guichet") ? "cle-guichet" : "cle-sirh")) return rep({ ok: false }, 401);
    if (u === "http://guichet/api/robot/taches") return rep(await tachesRobot(db));
    if (u === "http://guichet/api/robot/rapports") return rep(await enregistrerRapport(db, corps.numero, corps.rapport));
    if (u === "http://guichet/api/robot/passages") { await enregistrerPassage(db, corps); return rep({ ok: true }); }
    if (u === "http://sirh/api/robot/v1/cycles/affectations") {
      if (sirhEnPanne) return rep({}, 503);
      appelsSirh.push({ reference: corps.reference, simulation: corps.simulation });
      const refus = corps.collaborateurs.includes(2000);
      return rep({ ok: !refus, applique: !refus && !corps.simulation, dejaTraite: false, erreur: null, cycle: { code: corps.codeCycle, libelle: "Équipe du matin 35 h", heures: 35 },
        resultats: [{ nom: refus ? "Paul Partiel" : "Julie Noël", ok: !refus, erreurs: refus ? ["un avenant au contrat est nécessaire"] : [], alertes: [] }] });
    }
    return rep({}, 404);
  }) as typeof fetch;
  const cfg = { guichetUrl: "http://guichet", guichetCle: "cle-guichet", sirhUrl: "http://sirh", sirhCle: "cle-sirh", fetch: faux, attenteMs: 1, essais: 2 };
  const b = await passage(cfg);
  assert.deepEqual([b.vus, b.controles, b.executes, b.refus, b.erreurs], [3, 1, 1, 1, 0]);
  assert.deepEqual(appelsSirh, [{ reference: bon.numero, simulation: true }, { reference: mauvais.numero, simulation: true }, { reference: bon.numero, simulation: false }]);
  assert.equal((await lireTicket(db, rh, bon.numero))!.ticket.statut, "traite");
  const ko = (await lireTicket(db, rh, mauvais.numero))!;
  assert.equal(ko.ticket.statut, "a_completer");
  assert.match(JSON.stringify(ko.ticket.rapportRobot), /Paul Partiel : un avenant/);
  assert.equal((await passage(cfg)).vus, 0); // plus rien à faire : aucun appel inutile au SIRH
  assert.equal(appelsSirh.length, 3);
  // panne du SIRH : le ticket reste en file, avec un essai compté
  const t3 = ok(await creerTicket(db, mgr, { type: "cycle_horaire", donneesCycle: cycle() }));
  sirhEnPanne = true;
  const b3 = await passage(cfg);
  assert.equal(b3.erreurs, 1);
  const l3 = (await lireTicket(db, rh, t3.numero))!;
  assert.equal(l3.ticket.statut, "nouveau"); assert.equal(l3.ticket.tentatives, 1);
  // mauvaise clé côté Guichet : passage interrompu proprement
  assert.match((await passage({ ...cfg, guichetCle: "fausse" })).message!, /clé d'accès refusée/);
  // traduction d'une erreur globale et d'un doublon évité
  assert.equal(rapportCycle("controle", cycle(), { ok: false, applique: false, dejaTraite: false, erreur: "Cycle « X » inconnu dans le SIRH.", cycle: null, resultats: [] }).issue, "refus");
  const dj = rapportCycle("execution", cycle(), { ok: true, applique: false, dejaTraite: true, erreur: null, cycle: { code: "MATIN-35", libelle: "Matin", heures: 35 }, resultats: [{ nom: "Julie Noël", ok: true, erreurs: [], alertes: [] }] });
  assert.equal(dj.issue, "ok"); assert.equal(dj.dejaTraite, true);
  assert.equal(typeof configDepuisEnv({} as NodeJS.ProcessEnv), "string");
  assert.equal(typeof configDepuisEnv({ SIRH_URL: "http://s/", ROBOT_API_KEY: "x".repeat(30) } as unknown as NodeJS.ProcessEnv), "object");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireCollaborateurs, lireDate, lireNombre } from "../src/lib/import-csv";

const reel = new Uint8Array(readFileSync("data/collaborateurs.csv"));
const enc = (s: string) => new TextEncoder().encode(s);
const ENTETE = "id_collaborateur;nom;prenom;email;date_naissance;date_embauche;type_contrat;code_service;intitule_poste;niveau_classification;salaire_brut_mensuel;taux_temps_travail;solde_cp;solde_rtt;id_manager;profil_acces;niveau_formation;competences_cles;date_fin_contrat";
const ligne = (o: Partial<Record<string, string>> = {}) => {
  const d: Record<string, string> = { id: "1", nom: "DUPONT", prenom: "Anne", email: "a.dupont@x.fr", nais: "01/02/1990", emb: "01/03/2020", type: "CDI", svc: "RH", poste: "Assistante RH", classif: "Employé N1", sal: "2000", taux: "1.0", cp: "10", rtt: "2", mgr: "", profil: "COLLABORATEUR", form: "Bac+3", comp: "Excel", fin: "", ...o };
  return [d.id, d.nom, d.prenom, d.email, d.nais, d.emb, d.type, d.svc, d.poste, d.classif, d.sal, d.taux, d.cp, d.rtt, d.mgr, d.profil, d.form, d.comp, d.fin].join(";");
};
const lire = (...l: string[]) => lireCollaborateurs(enc([ENTETE, ...l].join("\n")));

test("fichier réel : détection du format et des accents", () => {
  const r = lireCollaborateurs(reel);
  assert.equal(r.encodage, "windows-1252");
  assert.equal(r.separateur, ";");
  assert.equal(r.erreurFatale, null);
  assert.equal(r.lignesLues, 100);
  assert.equal(r.lignes.length, 100);
  assert.equal(r.lignes[0].niveauClassification, "Employé N3");
  assert.equal(r.lignes[0].dateNaissance, "1981-11-24");
  assert.equal(r.lignes[0].salaireBrutMensuel, 2151.01);
});

test("fichier réel : anomalies attendues", () => {
  const r = lireCollaborateurs(reel);
  const par = (col: string, txt: RegExp) => r.anomalies.filter((a) => a.colonne === col && txt.test(a.message));
  assert.equal(r.anomalies.filter((a) => a.severite === "erreur").length, 0);
  assert.equal(par("email", /déjà utilisée/).length, 2);
  assert.equal(par("date_fin_contrat", /devrait avoir une date de fin/).length, 8);
  assert.ok(par("intitule_poste", /mal formé/).length > 0);
  assert.equal(par("id_manager", /n'existe pas/).length, 0);
});

test("dates : deux formats, dates impossibles refusées", () => {
  assert.equal(lireDate("24/11/1981"), "1981-11-24");
  assert.equal(lireDate("1981-11-24"), "1981-11-24");
  assert.equal(lireDate("31/02/1980"), null);
  assert.equal(lireDate("n'importe quoi"), null);
});

test("nombres : virgule ou point", () => {
  assert.equal(lireNombre("2151,01"), 2151.01);
  assert.equal(lireNombre("2151.01"), 2151.01);
  assert.equal(lireNombre("abc"), null);
});

test("UTF-8 avec virgule comme séparateur", () => {
  const csv = ENTETE.replaceAll(";", ",") + "\n" + ligne({ nom: "LÉVÊQUE" }).replaceAll(";", ",");
  const r = lireCollaborateurs(enc(csv));
  assert.equal(r.encodage, "utf-8");
  assert.equal(r.separateur, ",");
  assert.equal(r.lignes[0].nom, "LÉVÊQUE");
});

test("lignes rejetées avec message clair et numéro de ligne", () => {
  const r = lire(
    ligne({ id: "1" }),
    ligne({ id: "2", nais: "31/02/1980" }),
    ligne({ id: "3", type: "Intérim" }),
    ligne({ id: "1", email: "autre@x.fr" }),
    ligne({ id: "5", taux: "1.5" }),
    ligne({ id: "6", sal: "-10" }),
  );
  assert.deepEqual(r.lignes.map((l) => l.idCollaborateur), [1]);
  const erreurs = r.anomalies.filter((a) => a.severite === "erreur");
  assert.equal(erreurs.length, 5);
  assert.deepEqual(erreurs.map((e) => e.ligne), [3, 4, 5, 6, 7]);
  assert.match(erreurs[0].message, /31\/02\/1980/);
});

test("colonne obligatoire absente : erreur globale", () => {
  const r = lireCollaborateurs(enc("id_collaborateur;nom\n1;DUPONT"));
  assert.match(r.erreurFatale ?? "", /absentes/);
});

test("boucle hiérarchique et manager inconnu signalés", () => {
  const r = lire(ligne({ id: "1", mgr: "2" }), ligne({ id: "2", email: "b@x.fr", mgr: "1" }), ligne({ id: "3", email: "c@x.fr", mgr: "99" }));
  assert.equal(r.anomalies.filter((a) => /Boucle/.test(a.message)).length, 1);
  assert.equal(r.anomalies.filter((a) => /n'existe pas dans le fichier/.test(a.message)).length, 1);
});

test("CDD sans date de fin et fin avant embauche : avertissements, ligne conservée", () => {
  const r = lire(ligne({ id: "1", type: "CDD" }), ligne({ id: "2", email: "b@x.fr", type: "CDD", fin: "01/01/2019" }));
  assert.equal(r.lignes.length, 2);
  assert.equal(r.anomalies.filter((a) => a.severite === "avertissement").length >= 2, true);
});

// Correctif du 01/12 : un manager absent du fichier mais déjà connu du SIRH n'est plus signalé.
test("Manager connu du SIRH : pas d'avertissement ; inconnu partout : avertissement explicite", () => {
  const csv = (m: string) => enc([ENTETE, `2001;MARTIN;Lea;l.martin@x.fr;01/01/1990;01/12/2026;CDI;VENTES;Vendeuse;Employé N1;1900;1;0;0;${m};COLLABORATEUR;;;`].join("\n"));
  const connus = new Set([1044]);
  assert.equal(lireCollaborateurs(csv("1044"), connus).anomalies.filter((a) => a.colonne === "id_manager").length, 0);
  const inconnu = lireCollaborateurs(csv("9999"), connus).anomalies.find((a) => a.colonne === "id_manager");
  assert.match(inconnu!.message, /ni dans le fichier ni dans le SIRH/);
  assert.match(lireCollaborateurs(csv("9999")).anomalies.find((a) => a.colonne === "id_manager")!.message, /n'existe pas dans le fichier/);
});

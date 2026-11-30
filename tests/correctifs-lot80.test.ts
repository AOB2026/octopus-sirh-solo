import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerPostesDepuisCollaborateurs } from "../src/lib/entree-db";
import { affecterPosition, basculerOnboarding, creerOffreDepuisPosition, modifierEmploi, modifierPosition, positionDe } from "../src/lib/entree-lot80-db";
import { checklistOnboarding, suggestionOffre, CHECKLIST_ONBOARDING } from "../src/lib/entree-lot80";
import { genererAlertes } from "../src/lib/alertes";
import { resultatDepuisSimplifie } from "../src/lib/bulletin-clarifie";
import { calculerBulletin, PARAM_PAIE_DEFAUT, VARIABLES_VIDES } from "../src/lib/paie";
import { CUMULS_VIDES } from "../src/lib/paie-reglementaire";
import { genererBulletinRegPdf } from "../src/lib/bulletin-reg-pdf";
import { moisPrecedents } from "../src/lib/bulletins-demo-db";
import { genererReglementPdf } from "../src/lib/reglement-interieur";

const RH: Acteur = { idUtilisateur: 1, idCollaborateur: null, role: "RH_ADMIN" };

test("alerte « Début de contrat » dans les 60 jours qui précèdent l'arrivée", () => {
  const p = { idCollaborateur: 1, nom: "N", prenom: "P", codeService: "RH", typeContrat: "CDI", niveauClassification: "Employé N2", dateEmbauche: "2026-12-10", dateFinContrat: null };
  const a = genererAlertes([p], "2026-11-29").filter((x) => x.type === "debut_contrat");
  assert.equal(a.length, 1); assert.equal(a[0].urgence, "rouge"); assert.equal(a[0].joursRestants, 11);
  assert.equal(genererAlertes([{ ...p, dateEmbauche: "2027-03-01" }], "2026-11-29").filter((x) => x.type === "debut_contrat").length, 0, "trop loin");
  assert.equal(genererAlertes([{ ...p, dateEmbauche: "2026-01-01" }], "2026-11-29").filter((x) => x.type === "debut_contrat").length, 0, "déjà arrivé");
});

test("bulletin simplifié converti au nouveau modèle sans changer un centime", async () => {
  const r = calculerBulletin({ salaireBrutMensuel: 2400, tauxTemps: 1, dateEmbauche: "2018-01-01", finPeriode: "2026-10-31", joursOuvresMois: 22, variables: { ...VARIABLES_VIDES, primeMontant: 150, primeLibelle: "Prime" } }, PARAM_PAIE_DEFAUT);
  const x = resultatDepuisSimplifie({ annee: 2026, mois: 10, lignes: r.lignes, brut: r.brutTotal, cotisationsSalariales: r.cotisationsSalariales, mutuelle: r.mutuelle, netAPayer: r.netAPayer,
    cotisationsPatronales: r.cotisationsPatronales, coutEmployeur: r.coutEmployeur, tauxTemps: 1, soldeCp: 12, soldeRtt: 3, cumuls: CUMULS_VIDES });
  assert.equal(x.totaux.brut, r.brutTotal); assert.equal(x.totaux.netAPayer, r.netAPayer); assert.equal(x.totaux.coutEmployeur, r.coutEmployeur);
  assert.equal(Math.round(x.remuneration.reduce((s, l) => s + l.montant, 0) * 100) / 100, r.brutTotal, "rémunération = brut");
  assert.equal(Math.round((x.totaux.netSocial - r.mutuelle) * 100) / 100, r.netAPayer, "net social - mutuelle = net payé");
  const pdf = await genererBulletinRegPdf({ libellePeriode: "octobre 2026", debut: "2026-10-01", fin: "2026-10-31", idCollaborateur: 1001, prenom: "Sophie", nom: "Martin", poste: "Gestionnaire", classification: "Employé N3", typeContrat: "CDI",
    service: "RH", dateEmbauche: "2018-01-01", categorie: "non_cadre", tauxTemps: 1, numeroSecu: "", iban: "", modePaiement: "virement", resultat: x },
  { nom: "Nereis (société fictive)", adresse: "1 rue X, 75008 Paris", siret: "", ville: "Paris", representant: "" } as never, { siret: "12345678900011", ape: "4711D", urssaf: "Île-de-France", convention: "Commerce de détail", idcc: "2216" } as never);
  assert.ok((await PDFDocument.load(pdf)).getPageCount() >= 1);
});

test("mois précédents la date de référence (bulletins de démonstration)", () => {
  assert.deepEqual(moisPrecedents("2026-01-15", 3), [{ annee: 2025, mois: 10 }, { annee: 2025, mois: 11 }, { annee: 2025, mois: 12 }]);
});

test("règlement intérieur : encarts de signature complets même avec des textes longs", async () => {
  const pdf = await genererReglementPdf({ nom: "Nereis", adresse: "Paris" } as never, { nom: "Marie Durand-Lefebvre", fonction: "Présidente-directrice générale de Nereis et de ses filiales" }, "x", new Date(),
    { nom: "Jean-Baptiste Noël de la Fontaine-Valmont", fonction: "Responsable adjoint du service logistique, approvisionnement et transport", le: new Date() });
  assert.ok((await PDFDocument.load(pdf)).getPageCount() >= 2);
});

test("suggestion d'offre rédigée à partir de la fiche de poste", () => {
  const s = suggestionOffre({ intitule: "Conseiller de vente", typeContrat: "CDI", localisation: "Magasin de Montreuil", service: "VENTES", manager: "Anne François", salaireMin: 22500, salaireMax: 23500, classification: "Employé N2" },
    { mission: "Accueillir et conseiller les clients.", activites: "- Accueillir les clients\n- Encaisser", competences: "- Relation client\n- Sens du service", conditions: "Travail le samedi." }, null);
  assert.match(s.description, /recrute un\(e\) Conseiller de vente en CDI, basé\(e\) à Magasin de Montreuil/);
  assert.match(s.description, /- Encaisser/); assert.match(s.description, /22\s500 € et 23\s500 €/);
  assert.equal(s.competences, "Relation client|Sens du service");
});

test("module Entrée : offre depuis une position vide, rattachement avec motif, modifications, onboarding", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerPostesDepuisCollaborateurs(db);
  const [ouverte] = await db.select().from(schema.postes).where(eq(schema.postes.statut, "ouvert"));
  assert.ok(ouverte);
  // Offre préremplie
  const r = await creerOffreDepuisPosition(db, RH, ouverte.id);
  assert.ok(r.ok && !r.existante);
  const [o] = await db.select().from(schema.offres).where(eq(schema.offres.id, r.ok ? r.id : 0));
  assert.equal(o.intitule, ouverte.intitule); assert.equal(o.idPoste, ouverte.id); assert.equal(o.localisation, ouverte.etablissement); assert.equal(o.idManager, ouverte.idManagerPoste);
  assert.ok(Number(o.salaireMin) > 0 && o.description!.includes(ouverte.intitule) && o.statut === "Brouillon");
  const r2 = await creerOffreDepuisPosition(db, RH, ouverte.id);
  assert.ok(r2.ok && r2.existante && r2.id === o.id, "pas de doublon");
  assert.equal((await creerOffreDepuisPosition(db, { ...RH, role: "MANAGER" }, ouverte.id)).ok, false);
  // Rattachement : un salarié qui a déjà une position → motif obligatoire, ancienne position libérée
  const [c] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.statut, "en_poste")).limit(1);
  const avant = await positionDe(db, c.idCollaborateur);
  assert.ok(avant);
  assert.equal((await affecterPosition(db, RH, c.idCollaborateur, ouverte.id, "", "", "2026-11-29")).ok, false, "motif obligatoire");
  const a = await affecterPosition(db, RH, c.idCollaborateur, ouverte.id, "Promotion", "nouveau périmètre", "2026-11-29");
  assert.ok(a.ok && a.liberee === avant!.code);
  assert.equal((await positionDe(db, c.idCollaborateur))?.id, ouverte.id);
  assert.equal((await db.select().from(schema.postes).where(eq(schema.postes.id, avant!.id)))[0].statut, "ouvert");
  const [c2] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, c.idCollaborateur));
  assert.equal(c2.intitulePoste, ouverte.intitule);
  const h = await db.select().from(schema.affectationsPositions).where(eq(schema.affectationsPositions.idCollaborateur, c.idCollaborateur));
  assert.equal(h.length, 1); assert.equal(h[0].motif, "Promotion"); assert.equal(h[0].codeAncien, avant!.code);
  // Modifications des éléments clés
  const [e] = await db.select().from(schema.emplois).limit(1);
  if (e) {
    assert.ok((await modifierEmploi(db, RH, e.id, { intitule: "Emploi renommé", codeService: e.codeService, niveauClassification: e.niveauClassification, typeContrat: "CDI", dateFinPrevue: null, codeGrille: 3, idEmploiManager: null })).ok);
    assert.equal((await db.select().from(schema.emplois).where(eq(schema.emplois.id, e.id)))[0].intitule, "Emploi renommé");
  }
  assert.ok((await modifierPosition(db, RH, avant!.id, { intitule: "Poste modifié", etablissement: "Siège (Paris 8e)", idManagerPoste: null, typeContrat: "CDD", salaireReference: 2100, niveauClassification: "Employé N2" })).ok);
  assert.equal((await db.select().from(schema.postes).where(eq(schema.postes.id, avant!.id)))[0].typeContrat, "CDD");
  // Onboarding : seulement contrat finalisé
  const [ct] = await db.insert(schema.contratsEmbauche).values({ idPoste: avant!.id, prenom: "Léa", nom: "Test", emailPerso: "lea@x.fr", typeContrat: "CDI", dateDebut: "2026-12-15", salaireBrut: "2000", statut: "attente_rh" }).returning();
  assert.equal((await basculerOnboarding(db, RH, ct.id, "dpae", true, "RH")).ok, false);
  await db.update(schema.contratsEmbauche).set({ statut: "signe" }).where(eq(schema.contratsEmbauche.id, ct.id));
  assert.ok((await basculerOnboarding(db, RH, ct.id, "dpae", true, "RH")).ok);
  const [ct2] = await db.select().from(schema.contratsEmbauche).where(eq(schema.contratsEmbauche.id, ct.id));
  const l = checklistOnboarding(ct2.onboarding);
  assert.equal(l.length, CHECKLIST_ONBOARDING.length); assert.equal(l.filter((t) => t.fait).length, 1);
  assert.ok(l.some((t) => /DPAE/.test(t.libelle)) && l.some((t) => /mutuelle/i.test(t.libelle)) && l.some((t) => /prévoyance/i.test(t.libelle)) && l.some((t) => /poste de travail/i.test(t.libelle)) && l.some((t) => /Communication interne/.test(t.libelle)));
});

test("lot 82 : motifs de sortie compatibles avec le contrat (pas de démission sur un CDD)", async () => {
  const { motifsCompatibles } = await import("../src/lib/pilotage");
  const { procedureSortie } = await import("../src/lib/offboarding");
  assert.ok(motifsCompatibles("CDI").includes("Démission"));
  assert.ok(!motifsCompatibles("CDD").includes("Démission") && !motifsCompatibles("CDD").includes("Rupture conventionnelle") && !motifsCompatibles("CDD").includes("Licenciement"));
  assert.ok(motifsCompatibles("CDD").includes("Rupture anticipée du CDD"));
  assert.equal(procedureSortie("Rupture anticipée du CDD", "Employé", 6).preavisMois, null);
});

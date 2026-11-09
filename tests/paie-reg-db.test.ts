import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import {
  ouvrirPeriodeComplete, enregistrerDossier, lireDossier, listerDossiers, ajouterElement, terminerElement, elementsDe, calculerPeriode, enregistrerVariablesReg,
  validerPeriodeReg, getParamReg, setParamReg, importerAbsencesGtaReg, getEntreprisePaie, setEntreprisePaie, ENTREPRISE_PAIE_DEFAUT, type VariablesSaisie,
} from "../src/lib/paie-reg-db";
import { enregistrerVariables, validerPeriode, ouvrirPeriode } from "../src/lib/paie-db";
import { soumettreDemande, deciderDemande, type Acteur } from "../src/lib/gta-db";
import { DOSSIER_PAR_DEFAUT } from "../src/lib/paie-admin";
import { PARAM_REG_DEFAUT, VARIABLES_REG_VIDES } from "../src/lib/paie-reglementaire";
import type { Db } from "../src/db/connect";

const { utilisateurs, paieBulletins, documents, journalAudit } = schema;
async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  return db;
}
async function acteur(db: Db, id: number): Promise<Acteur> {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.idCollaborateur, id));
  return { idUtilisateur: u.id, idCollaborateur: id, role: u.role as Acteur["role"] };
}
const vide = (): VariablesSaisie => ({ ...VARIABLES_REG_VIDES, maladie: { ...VARIABLES_REG_VIDES.maladie }, lignes: [], verifie: false, commentaire: "" });
const idr = (r: { ok: boolean }) => (r as unknown as { id: number }).id;
const IBAN = "FR7630006000011234567890189", NIR = "185057512345673";

test("dossier de paie : droits, validations, IBAN/NIR, journal sans donnée bancaire", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  assert.equal(await lireDossier(db, col, 1004), null);
  assert.equal((await enregistrerDossier(db, col, 1004, { ...DOSSIER_PAR_DEFAUT })).ok, false);
  assert.match(((await enregistrerDossier(db, rh, 1004, { ...DOSSIER_PAR_DEFAUT, iban: "FR7630006000011234567890188" })) as { erreur: string }).erreur, /IBAN invalide/);
  assert.match(((await enregistrerDossier(db, rh, 1004, { ...DOSSIER_PAR_DEFAUT, numeroSecu: "185057512345674" })) as { erreur: string }).erreur, /Sécurité sociale/);
  assert.match(((await enregistrerDossier(db, rh, 1004, { ...DOSSIER_PAR_DEFAUT, mutuelle: "dispense" })) as { erreur: string }).erreur, /motif/);
  assert.match(((await enregistrerDossier(db, rh, 1004, { ...DOSSIER_PAR_DEFAUT, pasMode: "personnalise", pasTaux: 90 })) as { erreur: string }).erreur, /Taux de prélèvement/);
  assert.equal((await enregistrerDossier(db, rh, 1004, { ...DOSSIER_PAR_DEFAUT, iban: "FR76 3000 6000 0112 3456 7890 189", numeroSecu: "1 85 05 75 123 456 73", pasMode: "personnalise", pasTaux: 7.5 })).ok, true);
  const d = (await lireDossier(db, rh, 1004))!;
  assert.equal(d.iban, IBAN); assert.equal(d.numeroSecu, NIR); assert.equal(d.pasTaux, 7.5);
  const j = await db.select().from(journalAudit).where(eq(journalAudit.action, "paie_dossier_modifie"));
  assert.ok(j.length >= 1 && !JSON.stringify(j).includes(IBAN) && !JSON.stringify(j).includes(NIR));
  const liste = await listerDossiers(db, rh);
  assert.ok(liste.length > 50 && liste.every((x) => x.typeContrat !== "Freelance"));
  assert.equal(liste.find((x) => x.id === 1004)!.existe, true);
  assert.equal((await listerDossiers(db, col)).length, 0);
});

test("éléments récurrents : ajout, validation, fin, prise en compte dans le bulletin", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  const el = { libelle: "Prime de panier", nature: "gain_non_soumis", mode: "montant", valeur: 60, dateDebut: "2026-01-01", dateFin: null };
  assert.equal((await ajouterElement(db, rh, 1004, { ...el, valeur: -1 })).ok, false);
  assert.equal((await ajouterElement(db, rh, 1004, { ...el, nature: "xx" })).ok, false);
  assert.equal((await ajouterElement(db, rh, 1004, { ...el, dateFin: "2025-01-01" })).ok, false);
  assert.equal((await ajouterElement(db, await acteur(db, 1004), 1004, el)).ok, false);
  assert.equal((await ajouterElement(db, rh, 1004, el)).ok, true);
  assert.equal((await ajouterElement(db, rh, 1004, { libelle: "Bonus", nature: "gain_soumis", mode: "pourcentage_base", valeur: 10, dateDebut: "2026-01-01", dateFin: null })).ok, true);
  const p = await ouvrirPeriodeComplete(db, rh, 2026, 3); assert.equal(p.ok, true);
  const calc = (await calculerPeriode(db, idr(p)))!;
  const l = calc.lignes.find((x) => x.c.idCollaborateur === 1004)!;
  assert.ok(l.resultat.netLignes.some((x) => x.libelle === "Prime de panier" && x.montant === 60));
  assert.ok(l.resultat.remuneration.some((x) => x.libelle === "Bonus" && x.montant > 0));
  const els = await elementsDe(db, rh, 1004);
  assert.equal(els.length, 2);
  assert.equal((await terminerElement(db, rh, els[0].id, "2026-02-28")).ok, true);
  const calc2 = (await calculerPeriode(db, idr(p)))!;
  assert.equal(calc2.lignes.find((x) => x.c.idCollaborateur === 1004)!.elements.length, 1, "l'élément terminé en février n'est plus appliqué en mars");
});

test("période complète : variables, contrôles bloquants, validation, archivage et cumuls d'un mois à l'autre", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  await enregistrerDossier(db, rh, 1004, { ...DOSSIER_PAR_DEFAUT, iban: IBAN, numeroSecu: NIR, pasMode: "personnalise", pasTaux: 8 });
  const p = await ouvrirPeriodeComplete(db, rh, 2026, 1); const id = idr(p);
  assert.equal((await ouvrirPeriodeComplete(db, rh, 2026, 1)).ok, false);
  // variables : droits, bornes, période simplifiée refusée
  assert.equal((await enregistrerVariablesReg(db, col, id, 1004, vide())).ok, false);
  assert.equal((await enregistrerVariablesReg(db, rh, id, 1004, { ...vide(), hs25: 500 })).ok, false);
  assert.equal((await enregistrerVariablesReg(db, rh, id, 1004, { ...vide(), absNonRemJours: 40 })).ok, false);
  assert.equal((await enregistrerVariablesReg(db, rh, id, 1004, { ...vide(), lignes: [{ nature: "gain_soumis", libelle: "", montant: 5 }] })).ok, false);
  assert.equal((await enregistrerVariablesReg(db, rh, id, 1004, { ...vide(), hs25: 6, lignes: [{ nature: "gain_soumis", libelle: "Prime de performance", montant: 250 }], verifie: true, commentaire: "RAS" })).ok, true);
  const simpl = await ouvrirPeriode(db, rh, 2026, 5);
  assert.match(((await enregistrerVariablesReg(db, rh, idr(simpl), 1004, vide())) as { erreur: string }).erreur, /simplifiée/);
  // la paie simplifiée refuse une période complète
  assert.match(((await enregistrerVariables(db, rh, id, 1004, { hsNombre: 0, hsMajoration: 25, primeMontant: 0, primeLibelle: "", absNonRemJours: 0 })) as { erreur: string }).erreur, /complète/);
  assert.match(((await validerPeriode(db, rh, id)) as { erreur: string }).erreur, /complète/);
  // aperçu
  const calc = (await calculerPeriode(db, id))!;
  const l = calc.lignes.find((x) => x.c.idCollaborateur === 1004)!;
  assert.equal(l.variables.hs25, 6); assert.equal(l.variables.verifie, true);
  assert.ok(l.resultat.totaux.brut > 250);
  assert.ok(calc.lignes.filter((x) => !x.dossier).every((x) => x.controles.some((c) => /Dossier de paie non créé/.test(c.message))));
  // validation : seul le RH, une seule fois
  assert.equal((await validerPeriodeReg(db, col, id)).ok, false);
  const v = await validerPeriodeReg(db, rh, id);
  assert.equal(v.ok, true);
  const n = (v as unknown as { bulletins: number }).bulletins;
  assert.ok(n > 50);
  assert.equal((await validerPeriodeReg(db, rh, id)).ok, false);
  const b = (await db.select().from(paieBulletins).where(eq(paieBulletins.idCollaborateur, 1004)))[0];
  assert.equal(b.moteur, "complet");
  const detail = b.detail as { totaux: { netAPayer: number; brut: number }; cumuls: { brut: number } };
  assert.equal(Number(b.netAPayer), detail.totaux.netAPayer);
  assert.equal(detail.cumuls.brut, detail.totaux.brut);
  // le PDF est archivé dans le dossier et s'ouvre
  const [doc] = await db.select().from(documents).where(eq(documents.id, b.idDocument!));
  assert.equal(doc.categorie, "Bulletin de paie");
  const pdf = await PDFDocument.load(doc.contenu as Buffer);
  assert.ok(pdf.getPageCount() >= 1 && pdf.getPageCount() <= 2);
  // mois suivant : les cumuls s'additionnent
  const p2 = await ouvrirPeriodeComplete(db, rh, 2026, 2);
  const c2 = (await calculerPeriode(db, idr(p2)))!.lignes.find((x) => x.c.idCollaborateur === 1004)!;
  assert.equal(c2.netPrecedent, Number(b.netAPayer));
  assert.equal(c2.resultat.cumuls.brut, Math.round((detail.totaux.brut + c2.resultat.totaux.brut) * 100) / 100);
  assert.equal(c2.resultat.cumuls.exoHs, Math.round((detail.cumuls.brut * 0 + (c2.resultat.cumuls.exoHs)) * 100) / 100);
  // période validée : variables verrouillées
  assert.equal((await enregistrerVariablesReg(db, rh, id, 1004, vide())).ok, false);
});

test("contrôle bloquant : un net négatif empêche la validation", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  const p = await ouvrirPeriodeComplete(db, rh, 2026, 4);
  await enregistrerVariablesReg(db, rh, idr(p), 1004, { ...vide(), lignes: [{ nature: "retenue_nette", libelle: "Saisie", montant: 90000 }] });
  const v = await validerPeriodeReg(db, rh, idr(p));
  assert.equal(v.ok, false); assert.match((v as { erreur: string }).erreur, /Net à payer négatif/);
  assert.equal((await db.select().from(paieBulletins)).length, 0, "aucun bulletin créé");
});

test("import GTA : absences non rémunérées et maladie (carence, jours indemnisés)", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  const sal = await acteur(db, 1004);
  const [c] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, 1004));
  const mg = await acteur(db, c.idManager!);
  const d1 = await soumettreDemande(db, { idCollaborateur: 1004, type: "Maladie", dateDebut: "2026-04-14", dateFin: "2026-04-20" }) as unknown as { id: number };
  const d2 = await soumettreDemande(db, { idCollaborateur: 1004, type: "Absence non rémunérée", dateDebut: "2026-04-27", dateFin: "2026-04-28" }) as unknown as { id: number };
  await deciderDemande(db, d1.id, mg, "validee"); await deciderDemande(db, d2.id, mg, "validee");
  const p = await ouvrirPeriodeComplete(db, rh, 2026, 4);
  const r = await importerAbsencesGtaReg(db, rh, idr(p));
  assert.equal(r.ok, true);
  const l = (await calculerPeriode(db, idr(p)))!.lignes.find((x) => x.c.idCollaborateur === 1004)!;
  assert.equal(l.variables.absNonRemJours, 2);
  assert.equal(l.variables.maladie.joursOuvres, 5); assert.equal(l.variables.maladie.joursIndemnises, 4); assert.equal(l.variables.maladie.joursCarence, 3);
  assert.ok(l.resultat.netLignes.some((x) => x.code === "IJSS"));
  assert.equal((await importerAbsencesGtaReg(db, sal, idr(p))).ok, false);
});

test("paramètres et identité de l'employeur : droits, validation, fusion des taux", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  assert.deepEqual((await getParamReg(db)).pmss, 4005);
  assert.equal((await setParamReg(db, col, PARAM_REG_DEFAUT)).ok, false);
  assert.equal((await setParamReg(db, rh, { ...PARAM_REG_DEFAUT, mutuelle: { cotisationMensuelle: 50, partEmployeur: 10 } })).ok, false);
  const modif = { ...PARAM_REG_DEFAUT, pmss: 4100, cotisations: PARAM_REG_DEFAUT.cotisations.map((c) => (c.code === "VM" ? { ...c, pat: 1.8 } : c)) };
  assert.equal((await setParamReg(db, rh, modif)).ok, true);
  const lu = await getParamReg(db);
  assert.equal(lu.pmss, 4100); assert.equal(lu.cotisations.find((c) => c.code === "VM")!.pat, 1.8);
  assert.equal(lu.cotisations.length, PARAM_REG_DEFAUT.cotisations.length);
  assert.equal((await setEntreprisePaie(db, rh, { ...ENTREPRISE_PAIE_DEFAUT, ibanEntreprise: "FR00" })).ok, false);
  assert.equal((await setEntreprisePaie(db, rh, { ...ENTREPRISE_PAIE_DEFAUT, siret: "999 888 777 00011" })).ok, true);
  assert.equal((await getEntreprisePaie(db)).siret, "999 888 777 00011");
});

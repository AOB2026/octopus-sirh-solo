import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { analyser, evaluer, executer, verifierDefinition, REQUETES_TYPES, VUES, type Definition, type Ligne } from "../src/lib/datalab";
import { construireVue, enregistrerRequete, executerRequete, historiqueExecutions, listerRequetes, supprimerRequete } from "../src/lib/datalab-db";
import { enregistrerVariablesReg, ouvrirPeriodeComplete, validerPeriodeReg } from "../src/lib/paie-reg-db";
import { listerAnomalies, mettreAJourAnomalie, synchroniserAnomalies, syntheseAnomalies, executerControlesDatalab, actionGroupee, syntheseParControle, clesRecurrentes } from "../src/lib/anomalies-paie-db";
import { assurerReglesDefaut } from "../src/lib/regles-paie-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const D = (o: Partial<Definition>): Definition => ({ vue: "vw_payroll_result", periodes: [], champs: [], filtres: [], groupe: [], agregations: [], tri: null, limite: 100, ...o });

test("formules : calcul, fonctions autorisées, aucune exécution de code arbitraire", () => {
  const ch = new Set(["brut", "net_a_payer", "service"]);
  const l: Ligne = { brut: 2000, net_a_payer: 1500, service: "RH", _prec: { brut: 1600 }, salaire_contractuel: 2100, minimum_legal: 1867.06 };
  const v = (e: string) => evaluer(analyser(e, ch), l);
  assert.equal(v("brut - net_a_payer"), 500);
  assert.equal(v("ROUND(PERCENT_CHANGE(brut, PREVIOUS_MONTH(brut)), 1)"), 25);
  assert.equal(v("IF(AND(brut > 1000, service = \"RH\"), \"oui\", \"non\")"), "oui");
  assert.equal(v("MAX(brut, 3000) / 2"), 1500);
  assert.equal(v("DIFFERENCE(CONTRACT_VALUE(), LEGAL_MINIMUM())"), 2100 - 1867.06);
  assert.equal(v("brut / 0"), null);
  assert.throws(() => analyser("process.exit(1)", ch), /caractère inattendu|symbole/);
  assert.throws(() => analyser("DROP(brut)", ch), /fonction inconnue/);
  assert.throws(() => analyser("salaire_secret + 1", ch), /champ inconnu/);
  assert.throws(() => analyser("brut; DELETE FROM collaborateurs", ch), /caractère inattendu|symbole/);
  assert.throws(() => analyser("PREVIOUS_MONTH(1)", ch), /nom de champ/);
});

test("exécution : filtres, colonne calculée, regroupement, tri, limite", () => {
  const lignes: Ligne[] = [{ periode: "2026-03", service: "RH", brut: 2000, nom: "A" }, { periode: "2026-03", service: "RH", brut: 3000, nom: "B" }, { periode: "2026-03", service: "IT", brut: 4000, nom: "C" }];
  const r = executer(D({ champs: ["nom", "brut"], formule: { nom: "double", expression: "brut * 2" }, filtres: [{ champ: "double", op: ">", valeur: "4500" }], tri: { champ: "brut", sens: "desc" }, limite: 1 }), lignes);
  assert.equal(r.total, 2); assert.equal(r.tronque, true); assert.deepEqual(r.lignes[0], { nom: "C", brut: 4000, double: 8000 });
  const g = executer(D({ groupe: ["service"], agregations: [{ champ: "brut", fn: "SUM" }, { champ: "brut", fn: "AVG" }, { champ: "", fn: "COUNT" }], tri: { champ: "sum_brut", sens: "desc" } }), lignes);
  assert.deepEqual(g.lignes, [{ service: "RH", sum_brut: 5000, avg_brut: 2500, nombre: 2 }, { service: "IT", sum_brut: 4000, avg_brut: 4000, nombre: 1 }]);
  assert.equal(executer(D({ filtres: [{ champ: "nom", op: "contient", valeur: "b" }] }), lignes).total, 1);
  let t = 0;
  assert.throws(() => executer(D({}), Array.from({ length: 2000 }, () => ({ brut: 1 })), () => (t += 1000)), /trop longue/);
});

test("liste blanche : vue, champs, limites ; requêtes types valides", () => {
  assert.match(verifierDefinition(D({ vue: "collaborateurs" }))[0], /Vue inconnue/);
  assert.match(verifierDefinition(D({ champs: ["iban"] })).join(), /Champ inconnu : iban/);
  assert.match(verifierDefinition(D({ limite: 100000 })).join(), /entre 1 et 5000/);
  for (const v of VUES) assert.ok(!v.champs.some((c) => /iban$|nir|secu/.test(c.cle)), `${v.id} expose une donnée sensible`);
  for (const r of REQUETES_TYPES) assert.deepEqual(verifierDefinition({ ...r.def, periodes: [] }), [], r.id);
});

test("DataLab en base : vues, requêtes types, journal, requêtes enregistrées ; centre d'anomalies", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerReglesDefaut(db);
  const u = async (id: number): Promise<Acteur> => { const [x] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, id)); return { idUtilisateur: x.id, idCollaborateur: id, role: x.role as Acteur["role"] }; };
  const rh1 = await u(1012), rh2 = await u(1014), col = await u(1004);
  const vide = { hs25: 0, hs50: 0, hc10: 0, hc25: 0, absNonRemJours: 0, maladie: { joursOuvres: 0, joursIndemnises: 0, joursCarence: 0, maintienPct: null }, verifie: false, commentaire: "" };
  const fev = (await ouvrirPeriodeComplete(db, rh1, 2026, 2) as unknown as { id: number }).id;
  assert.ok((await validerPeriodeReg(db, rh1, fev)).ok);
  const mars = (await ouvrirPeriodeComplete(db, rh1, 2026, 3) as unknown as { id: number }).id;
  await enregistrerVariablesReg(db, rh1, mars, 1005, { ...vide, lignes: [{ nature: "gain_soumis", libelle: "Rappel de salaire", montant: 900 }] });
  await enregistrerVariablesReg(db, rh1, mars, 1009, { ...vide, lignes: [{ nature: "gain_soumis", libelle: "Prime", montant: 3000 }, { nature: "gain_soumis", libelle: "Prime", montant: 3000 }] });

  assert.equal(await construireVue(db, col, "vw_payroll_result", [mars]), null);
  const res = await construireVue(db, rh1, "vw_payroll_result", [fev, mars]);
  assert.ok(res!.length > 100);
  const l1005 = res!.find((x) => x.matricule === 1005 && x.periode === "2026-03")!;
  assert.equal(l1005.statut_periode, "en cours"); assert.ok((l1005._prec as { brut: number }).brut > 0); assert.equal(l1005.prorata, 1);
  assert.ok(!JSON.stringify(res).includes("FR76")); // aucun IBAN

  const run = (id: string, periodes = [fev, mars]) => executerRequete(db, rh1, { ...REQUETES_TYPES.find((r) => r.id === id)!.def, periodes });
  const brut = await run("brut_15"); assert.ok(brut.ok);
  assert.ok((brut as unknown as { resultat: { lignes: { matricule: number }[] } }).resultat.lignes.some((x) => x.matricule === 1009));
  const dbl = await run("doublon_prime"); assert.deepEqual((dbl as unknown as { resultat: { lignes: { matricule: number }[] } }).resultat.lignes.map((x) => x.matricule), [1009]);
  const rap = await run("rappel_sans_commentaire"); assert.deepEqual((rap as unknown as { resultat: { lignes: { matricule: number }[] } }).resultat.lignes.map((x) => x.matricule), [1005]);
  for (const r of REQUETES_TYPES) assert.ok((await run(r.id)).ok, r.id);
  assert.equal((await executerRequete(db, col, D({ periodes: [mars] }))).ok, false);
  const ex = await executerRequete(db, rh1, D({ periodes: [mars], champs: ["matricule", "brut"] }), { export: true });
  assert.ok(ex.ok);
  const h = await historiqueExecutions(db, rh1);
  assert.ok(h.length >= REQUETES_TYPES.length + 4); assert.equal(h[0].x.export, true);

  const s = await enregistrerRequete(db, rh1, { nom: "Brut par service", description: "", partagee: true, definition: D({ periodes: [mars], groupe: ["service"], agregations: [{ champ: "brut", fn: "SUM" }] }) });
  assert.ok(s.ok); const idq = (s as { id: number }).id;
  assert.equal((await enregistrerRequete(db, rh2, { id: idq, nom: "Piratage", description: "", partagee: true, definition: D({}) })).ok, false);
  assert.ok((await listerRequetes(db, rh2)).some((r) => r.id === idq && !r.moi));
  assert.ok((await executerRequete(db, rh2, D({ periodes: [mars], groupe: ["service"], agregations: [{ champ: "brut", fn: "SUM" }] }), { idRequete: idq })).ok);
  assert.equal((await listerRequetes(db, rh1)).find((r) => r.id === idq)?.resultatControle !== null, true);
  assert.equal((await supprimerRequete(db, rh2, idq)).ok, false); assert.ok((await supprimerRequete(db, rh1, idq)).ok);

  // centre d'anomalies : synchronisation, traitement, réapparition, figeage à la validation
  const sy = await synchroniserAnomalies(db, rh1, mars); assert.ok(sy.ok);
  let an = await listerAnomalies(db, rh1, { idPeriode: mars, aTraiter: true });
  const doublon = an.find((x) => x.idCollaborateur === 1009 && x.controle === "DOUBLON_LIGNE")!;
  assert.equal(doublon.priorite, "bloquant");
  assert.match((await mettreAJourAnomalie(db, rh1, doublon.id, { action: "justifier", decision: "Accepté" }) as { erreur: string }).erreur, /bloquante ne peut pas être justifiée/);
  const prime = an.find((x) => x.idCollaborateur === 1009 && x.controle === "PRIME_ELEVEE")!;
  assert.equal((await mettreAJourAnomalie(db, rh1, prime.id, { action: "justifier", decision: "" })).ok, false);
  assert.ok((await mettreAJourAnomalie(db, rh1, prime.id, { action: "justifier", decision: "Prime d'inventaire validée par la direction", justificatif: "Note DRH 2026-03" })).ok);
  assert.ok((await mettreAJourAnomalie(db, rh1, doublon.id, { action: "corriger", commentaire: "Ligne en double supprimée" })).ok);
  await enregistrerVariablesReg(db, rh1, mars, 1009, { ...vide, lignes: [{ nature: "gain_soumis", libelle: "Prime", montant: 3000 }] });
  const sy2 = await synchroniserAnomalies(db, rh1, mars) as { disparues: number }; assert.ok(sy2.disparues >= 1);
  an = await listerAnomalies(db, rh1, { idPeriode: mars });
  assert.equal(an.find((x) => x.id === doublon.id)?.statut, "disparue");
  assert.equal(an.find((x) => x.id === prime.id)?.statut, "justifiee");
  assert.equal((await syntheseAnomalies(db, mars)).bloquant, 0);
  assert.equal((await synchroniserAnomalies(db, col, mars)).ok, false);
  // lot 55 : contrôles DataLab versés au centre d'anomalies, non effacés par les contrôles du calcul ; actions groupées
  assert.equal((await executerControlesDatalab(db, col, mars)).ok, false);
  const dl = await executerControlesDatalab(db, rh1, mars); assert.ok(dl.ok);
  let dla = (await listerAnomalies(db, rh1, { idPeriode: mars, aTraiter: true })).filter((x) => x.controle.startsWith("DL_"));
  assert.ok(dla.some((x) => x.idCollaborateur === 1005 && x.controle === "DL_RAPPEL_SANS_COMMENTAIRE"), dla.map((x) => x.controle).join(","));
  await synchroniserAnomalies(db, rh1, mars);
  assert.equal((await listerAnomalies(db, rh1, { idPeriode: mars, aTraiter: true })).filter((x) => x.controle.startsWith("DL_")).length, dla.length, "les contrôles du calcul ne résolvent pas les anomalies DataLab");
  const dl2 = await executerControlesDatalab(db, rh1, mars); assert.ok(dl2.ok && dl2.nouvelles === 0, "pas de doublon");
  assert.equal((await actionGroupee(db, rh1, dla.map((x) => x.id), "justifier", "")).ok, false);
  const g = await actionGroupee(db, rh1, dla.map((x) => x.id), "prendre"); assert.ok(g.ok && g.traitees === dla.length);
  const g2 = await actionGroupee(db, rh1, dla.map((x) => x.id), "justifier", "Écarts contrôlés et acceptés en revue de paie"); assert.ok(g2.ok && g2.traitees === dla.length);
  dla = (await listerAnomalies(db, rh1, { idPeriode: mars })).filter((x) => x.controle.startsWith("DL_"));
  assert.ok(dla.every((x) => x.statut === "justifiee"));
  assert.ok((await syntheseParControle(db, mars)).some((c) => c.controle === "DL_RAPPEL_SANS_COMMENTAIRE" && c.justifiees >= 1));
  assert.ok((await clesRecurrentes(db, mars)) instanceof Set);
  assert.ok((await validerPeriodeReg(db, rh1, mars)).ok);
  assert.equal((await synchroniserAnomalies(db, rh1, mars)).ok, false);
  assert.equal((await mettreAJourAnomalie(db, rh1, prime.id, { action: "rouvrir" })).ok, false);
  const anv = await executerRequete(db, rh1, D({ vue: "vw_payroll_anomaly", periodes: [mars], groupe: ["controle"], agregations: [{ champ: "", fn: "COUNT" }] }));
  assert.ok(anv.ok);
});

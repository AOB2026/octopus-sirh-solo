import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { comparerMinima, regleRetenue, verifierRegle, type Regle, type SaisieRegle } from "../src/lib/regles-paie";
import { assurerReglesDefaut, changerStatutRegle, enregistrerRegle, historiqueRegle, listerRegles, reglesValidees } from "../src/lib/regles-paie-db";
import { calculerPeriode, ouvrirPeriodeComplete, enregistrerVariablesReg, getParamReg, setParamReg } from "../src/lib/paie-reg-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const R = (o: Partial<Regle>): Regle => ({ id: 1, code: "MIN_CONV", nom: "Min", description: "", categorie: "minimum_salaire", origine: "idcc", reference: "Avenant X", url: "", datePublication: null, dateEffet: "2026-01-01", dateFin: null, population: "Employé N1", valeur: 1900, unite: "EUR/mois", conditions: "", priorite: 0, statut: "valide", fictive: false, version: 1, idAuteur: null, idValideur: null, ...o });

test("règle retenue : date d'effet, population, statut, conflit signalé sans décision silencieuse", () => {
  const rs = [R({ id: 1 }), R({ id: 2, dateEffet: "2026-07-01", valeur: 1950 }), R({ id: 3, statut: "a_valider", valeur: 3000 }), R({ id: 4, population: "Cadre", valeur: 2500 })];
  assert.equal(regleRetenue(rs, "MIN_CONV", "2026-03-31", "Employé N1")?.regle.id, 1);
  const juillet = regleRetenue(rs, "MIN_CONV", "2026-07-31", "Employé N1")!;
  assert.equal(juillet.regle.valeur, 1950); assert.equal(juillet.conflit.length, 1); // deux règles validées concurrentes
  assert.equal(regleRetenue(rs, "MIN_CONV", "2026-03-31", "TAM N2"), null);
  const prio = regleRetenue([R({ id: 1, valeur: 1900, priorite: 5 }), R({ id: 2, valeur: 1950 })], "MIN_CONV", "2026-03-01", "Employé N1")!;
  assert.equal(prio.regle.id, 1); assert.equal(prio.conflit[0].id, 2);
});

test("comparaison des minima : légal, conventionnel, entreprise, contrat, versé", () => {
  const base = { regles: [R({}), R({ id: 9, code: "MIN_ENT", origine: "accord", valeur: 2000, reference: "Accord NAO 2026" })], date: "2026-03-31", classification: "Employé N1", smicMensuelTempsPlein: 1867.06, eligibleSmic: true };
  const c = comparerMinima({ ...base, tauxTemps: 1, salaireContractuel: 1950, salaireVerse: 1950 });
  assert.equal(c.legal, 1867.06); assert.equal(c.conventionnel?.valeur, 1900); assert.equal(c.entreprise?.valeur, 2000);
  assert.equal(c.applicable, 2000); assert.match(c.source, /Accord NAO/); assert.equal(c.ecart, -50); assert.equal(c.conforme, false);
  const tp = comparerMinima({ ...base, regles: [R({})], tauxTemps: 0.5, salaireContractuel: 1950, salaireVerse: null });
  assert.equal(tp.applicable, 950); assert.equal(tp.contractuel, 975); assert.equal(tp.conforme, true);
  assert.equal(comparerMinima({ ...base, regles: [R({ fictive: true, valeur: 5000 })], tauxTemps: 1, salaireContractuel: 1950, salaireVerse: null }).fictif, true);
});

test("saisie d'une règle : source obligatoire, dates cohérentes", () => {
  const s: SaisieRegle = { ...R({}), reference: "", url: "http://x", dateFin: "2025-01-01" };
  const e = verifierRegle(s).join(" ");
  assert.match(e, /Référence/); assert.match(e, /https/); assert.match(e, /date de fin/);
});

test("cycle de validation en base : séparation des fonctions, rejet motivé, versions, effet sur le calcul de paie", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const u = async (id: number): Promise<Acteur> => { const [x] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, id)); return { idUtilisateur: x.id, idCollaborateur: id, role: x.role as Acteur["role"] }; };
  const rh1 = await u(1012), rh2 = await u(1014), col = await u(1004);
  assert.equal(await assurerReglesDefaut(db), 8); assert.equal(await assurerReglesDefaut(db), 0);
  assert.ok((await reglesValidees(db)).every((r) => r.fictive));
  const saisie: SaisieRegle = { ...R({}), population: "TAM N1", valeur: 2600, reference: "Accord d'entreprise du 1er mars 2026, art. 4", code: "MIN_ENT", origine: "accord", fictive: false };
  assert.equal((await enregistrerRegle(db, col, saisie)).ok, false);
  const cr = await enregistrerRegle(db, rh1, saisie); assert.ok(cr.ok);
  const id = (cr as { id: number }).id;
  assert.equal((await changerStatutRegle(db, rh1, id, "valider")).ok, false); // brouillon
  assert.ok((await changerStatutRegle(db, rh1, id, "soumettre")).ok);
  const auto = await changerStatutRegle(db, rh1, id, "valider");
  assert.equal(auto.ok, false); assert.match((auto as { erreur: string }).erreur, /Séparation des fonctions/);
  assert.match((await changerStatutRegle(db, rh2, id, "rejeter", "")) .ok ? "" : "commentaire", /commentaire/);
  assert.ok((await changerStatutRegle(db, rh2, id, "rejeter", "Référence incomplète")).ok);
  assert.ok((await changerStatutRegle(db, rh1, id, "soumettre")).ok);
  assert.ok((await changerStatutRegle(db, rh2, id, "valider", "Conforme à l'accord")).ok);

  // effet sur la paie : M. 1004 (TAM N1, 2 452,42 €) passe sous le minimum d'entreprise de 2 600 € : alerte, puis bloquant si paramétré
  const per = (await ouvrirPeriodeComplete(db, rh1, 2026, 3) as unknown as { id: number }).id;
  let l = (await calculerPeriode(db, per, undefined, [1004]))!.lignes[0];
  const min = l.controles.find((c) => c.code === "MIN_SALAIRE")!;
  assert.equal(min.niveau, "avertissement"); assert.match(min.message, /Accord d'entreprise/); assert.match(min.attendu!, /2\s?600,00/);
  const p = await getParamReg(db);
  assert.ok((await setParamReg(db, rh1, { ...p, controles: { ...(p.controles ?? { variationBrutPct: 15, variationNetPct: 20, primeMax: 2000, absenceLongueJours: 15, heuresSupMax: 55, dossierModifieJours: 5, parCategorie: {} }), minimaBloquants: true } })).ok);
  l = (await calculerPeriode(db, per, undefined, [1004]))!.lignes[0];
  assert.equal(l.controles.find((c) => c.code === "MIN_SALAIRE")?.niveau, "erreur");

  // nouvelle version : l'ancienne reste intacte, puis prend fin la veille de la nouvelle date d'effet
  const v2 = await enregistrerRegle(db, rh1, { ...saisie, valeur: 2400, dateEffet: "2026-06-01" }, id);
  assert.ok(v2.ok);
  const id2 = (v2 as { id: number }).id;
  assert.equal((await enregistrerRegle(db, rh1, { ...saisie, valeur: 2300 }, id)).ok, false); // une version plus récente existe
  await changerStatutRegle(db, rh1, id2, "soumettre"); assert.ok((await changerStatutRegle(db, rh2, id2, "valider")).ok);
  const h = await historiqueRegle(db, rh1, id2);
  assert.deepEqual(h.map((x) => x.version), [2, 1]); assert.equal(h[1].dateFin, "2026-05-31"); assert.equal(h[0].valideur !== null, true);
  assert.ok((await listerRegles(db, rh1)).some((x) => x.id === id2)); assert.ok(!(await listerRegles(db, rh1)).some((x) => x.id === id));
  assert.equal((await listerRegles(db, col)).length, 0);
  // doublon de ligne ponctuelle : bloquant ; prime élevée : alerte
  const vide = { hs25: 0, hs50: 0, hc10: 0, hc25: 0, absNonRemJours: 0, maladie: { joursOuvres: 0, joursIndemnises: 0, joursCarence: 0, maintienPct: null }, verifie: false, commentaire: "" };
  await enregistrerVariablesReg(db, rh1, per, 1005, { ...vide, lignes: [{ nature: "gain_soumis", libelle: "Prime", montant: 2500 }, { nature: "gain_soumis", libelle: "Prime", montant: 2500 }] });
  const l5 = (await calculerPeriode(db, per, undefined, [1005]))!.lignes[0];
  assert.equal(l5.controles.find((c) => c.code === "DOUBLON_LIGNE")?.niveau, "erreur");
  assert.equal(l5.controles.find((c) => c.code === "PRIME_ELEVEE")?.niveau, "avertissement");
});

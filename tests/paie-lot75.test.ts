import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerReglesDefaut } from "../src/lib/regles-paie-db";
import { ouvrirPeriodeComplete, validerPeriodeReg } from "../src/lib/paie-reg-db";
import { comparer, expliquerEcart, type BulletinComparable } from "../src/lib/ecarts-paie";
import { commenterEcart, ecartsPeriode } from "../src/lib/ecarts-paie-db";
import { recapVariables, saisirVariables } from "../src/lib/paie-saisie-db";
import { filtrerTableur, tableurPaie, type Tableur } from "../src/lib/tableur-paie-db";
import { filtreDepuisParams, paramsDepuisFiltre } from "../src/lib/tableur-params";

const b = (id: number, net: number, rubriques: [string, number][] = [], o: Partial<BulletinComparable> = {}): BulletinComparable =>
  ({ id, nom: `S${id}`, service: "RH", brut: net * 1.3, net, cotisSal: net * 0.3, cout: net * 1.8, pas: 0, tauxPas: 5, rubriques: rubriques.map(([libelle, montant]) => ({ libelle, montant })), ...o });

test("écarts M / M-1 : niveaux, entrées et sorties, explication par rubrique, tri", () => {
  const m1 = [b(1, 2000, [["Salaire de base", 2500]]), b(2, 2000, [["Salaire de base", 2500]]), b(3, 2000), b(4, 1800)];
  const m = [b(1, 2020, [["Salaire de base", 2500]]), b(2, 2600, [["Salaire de base", 2500], ["Prime exceptionnelle", 750]]), b(3, 2150), b(5, 1500)];
  const l = comparer(m, m1);
  const par = new Map(l.map((x) => [x.id, x]));
  assert.equal(par.get(1)!.niveau, "stable"); assert.deepEqual(par.get(1)!.causes, []);
  assert.equal(par.get(2)!.niveau, "fort"); assert.equal(par.get(2)!.ecartNet, 600); assert.equal(par.get(2)!.pctNet, 30);
  assert.match(par.get(2)!.causes[0], /Nouvelle rubrique : Prime exceptionnelle \(\+750,00 €\)/);
  assert.equal(par.get(3)!.niveau, "a_verifier", "150 € d'écart : à vérifier même sous 20 %");
  assert.equal(par.get(4)!.niveau, "sortie"); assert.equal(par.get(5)!.niveau, "entree");
  assert.equal(l[0].id, 2, "les écarts forts en premier");
  const c = expliquerEcart(b(9, 0, [["Heures supplémentaires", 300]], { tauxPas: 7 }), b(9, 0, [["Heures supplémentaires", 100], ["Prime", 50]], { tauxPas: 5 }));
  assert.ok(c.some((x) => /Heures supplémentaires : \+200,00 €/.test(x)) && c.some((x) => /absente ce mois : Prime/.test(x)) && c.some((x) => /5 % → 7 %/.test(x)));
});

test("tableur : familles par défaut, filtre par rubrique, recherche, tri, total ; paramètres d'URL", () => {
  const t: Tableur = {
    provisoire: false,
    rubriques: [{ cle: "T:brut", libelle: "Brut", famille: "Totaux" }, { cle: "T:net", libelle: "Net à payer", famille: "Totaux" }, { cle: "R:Prime", libelle: "Prime", famille: "Rémunération" }, { cle: "S:CSG", libelle: "CSG", famille: "Cotisations salariales" }],
    lignes: [{ id: 1, nom: "ALPHA Ana", service: "RH", v: { "T:brut": 3000, "T:net": 2300, "R:Prime": 100, "S:CSG": 200 } }, { id: 2, nom: "BETA Bo", service: "IT", v: { "T:brut": 2000, "T:net": 1500, "S:CSG": 130 } }],
  };
  const d = filtrerTableur(t, filtreDepuisParams(new URLSearchParams("")));
  assert.deepEqual(d.colonnes.map((c) => c.cle), ["T:brut", "T:net"], "les totaux par défaut");
  assert.equal(d.totaux["T:brut"], 5000);
  const r = filtrerTableur(t, filtreDepuisParams(new URLSearchParams("r=R:Prime&tri=R:Prime&sens=desc")));
  assert.deepEqual(r.colonnes.map((c) => c.cle), ["R:Prime"], "seulement la rubrique choisie");
  assert.equal(r.lignes[0].id, 1);
  assert.equal(filtrerTableur(t, filtreDepuisParams(new URLSearchParams("q=beta"))).lignes.length, 1);
  assert.equal(filtrerTableur(t, filtreDepuisParams(new URLSearchParams("service=IT&fam=Cotisations salariales"))).totaux["S:CSG"], 130);
  const u = new URLSearchParams(paramsDepuisFiltre(7, filtreDepuisParams(new URLSearchParams("r=S:CSG&q=a")), { tri: "nom", sens: "desc" }));
  assert.equal(u.get("periode"), "7"); assert.deepEqual(u.getAll("r"), ["S:CSG"]); assert.equal(u.get("sens"), "desc");
});

test("en base : saisie unitaire et en masse, acompte, écarts M / M-1 avec commentaire, tableur ; droits", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerReglesDefaut(db);
  const u = async (id: number): Promise<Acteur> => { const [x] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, id)); return { idUtilisateur: x.id, idCollaborateur: id, role: x.role as Acteur["role"] }; };
  const rh = await u(1012), col = await u(1004);
  const fev = (await ouvrirPeriodeComplete(db, rh, 2026, 2) as unknown as { id: number }).id;
  assert.ok((await validerPeriodeReg(db, rh, fev)).ok);
  const mars = (await ouvrirPeriodeComplete(db, rh, 2026, 3) as unknown as { id: number }).id;

  assert.equal((await saisirVariables(db, col, mars, [1005], { type: "prime", libelle: "", valeur: 100 })).ok, false, "réservé à la RH");
  assert.equal((await saisirVariables(db, rh, mars, [], { type: "prime", libelle: "", valeur: 100 })).ok, false, "au moins un salarié");
  assert.equal((await saisirVariables(db, rh, mars, [1005], { type: "inconnu", libelle: "", valeur: 1 })).ok, false);
  assert.equal((await saisirVariables(db, rh, mars, [1005], { type: "prime", libelle: "", valeur: 0 })).ok, false, "montant positif");
  assert.equal((await saisirVariables(db, rh, mars, [1005], { type: "hs25", libelle: "", valeur: 500 })).ok, false, "bornes du moteur de paie");
  const masse = await saisirVariables(db, rh, mars, [1005, 1009, 1009], { type: "prime", libelle: "Prime de vacances", valeur: 750 });
  assert.ok(masse.ok && masse.n === 2, "doublons de sélection ignorés");
  assert.ok((await saisirVariables(db, rh, mars, [1005], { type: "prime", libelle: "Prime de vacances", valeur: 800 })).ok);
  assert.ok((await saisirVariables(db, rh, mars, [1005], { type: "hs25", libelle: "", valeur: 6 })).ok);
  assert.ok((await saisirVariables(db, rh, mars, [1009], { type: "acompte", libelle: "", valeur: 300 })).ok);
  const recap = await recapVariables(db, mars);
  const r5 = recap.find((x) => x.id === 1005)!, r9 = recap.find((x) => x.id === 1009)!;
  assert.deepEqual(r5.lignes.map((l) => [l.libelle, l.montant]), [["Prime de vacances", 800]], "même libellé : remplacé, pas de doublon");
  assert.equal(r5.hs25, 6); assert.equal(r9.acompte, 300);

  const e = await ecartsPeriode(db, rh, mars);
  assert.ok(e && e.precedente?.id === fev);
  const l5 = e!.lignes.find((x) => x.id === 1005)!;
  assert.notEqual(l5.niveau, "stable"); assert.ok(l5.ecartBrut > 800);
  assert.ok(l5.causes.some((c) => /Prime de vacances/.test(c)));
  assert.equal(e!.lignes.find((x) => x.id === 1009)!.ecartNet < e!.lignes.find((x) => x.id === 1009)!.ecartBrut, true, "l'acompte réduit le net payé");
  assert.equal(await ecartsPeriode(db, col, mars), null);
  assert.ok((await commenterEcart(db, { ...rh, email: "rh@test" }, mars, 1005, "Prime de vacances validée par la direction")).ok);
  assert.equal((await ecartsPeriode(db, rh, mars))!.commentaires["1005"].texte, "Prime de vacances validée par la direction");
  assert.ok((await commenterEcart(db, rh, mars, 1005, "  ")).ok);
  assert.equal((await ecartsPeriode(db, rh, mars))!.commentaires["1005"], undefined, "commentaire vide : supprimé");

  const t = await tableurPaie(db, rh, mars);
  assert.ok(t && t.provisoire && t.lignes.length > 50);
  assert.ok(t!.rubriques.some((x) => x.cle === "R:Prime de vacances"));
  const f = filtrerTableur(t!, filtreDepuisParams(new URLSearchParams("r=R:Prime de vacances")));
  assert.equal(f.totaux["R:Prime de vacances"], 1550);
  assert.equal(await tableurPaie(db, col, mars), null);
  const tf = await tableurPaie(db, rh, fev); assert.ok(tf && !tf.provisoire);
  const j = await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "paie_variables_saisies"));
  assert.equal(j.length, 4);
});

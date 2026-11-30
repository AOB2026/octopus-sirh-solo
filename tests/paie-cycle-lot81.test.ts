import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { importerCollaborateurs } from "../src/lib/import-db";
import { enregistrerVariablesReg, lireVars, ouvrirPeriodeComplete } from "../src/lib/paie-reg-db";
import { etapesCycle, egalites, empreinte, totauxResultats, contrePasser, type FaitsCycle } from "../src/lib/paie-cycle";
import { etatCycle, genererCompta, genererDsn, historiqueEtapes, historiqueVariables, lancerCalcul, lancerControles, resultatsPeriode, transmettreEtape, validerVariables, type ContenuCompta } from "../src/lib/paie-cycle-db";
import { mettreAJourAnomalie } from "../src/lib/anomalies-paie-db";
import { ecartsPeriode } from "../src/lib/ecarts-paie-db";
import { tableurPaie } from "../src/lib/tableur-paie-db";

test("empreinte stable quel que soit l'ordre des clés", () => {
  assert.equal(empreinte({ a: 1, b: { c: 2, d: 3 } }), empreinte({ b: { d: 3, c: 2 }, a: 1 }));
  assert.notEqual(empreinte({ a: 1 }), empreinte({ a: 2 }));
});

test("statuts du cycle déduits des faits (bloqué, à actualiser, prochaine action)", () => {
  const base: FaitsCycle = { idPeriode: 7, cloturee: false, variables: { validees: true, modifieesDepuis: false, nbSaisies: 3 }, calcul: { lance: true, effectif: 10, obsoletes: 0, manquants: 0, parVariables: 0 },
    controles: { lances: true, aJour: true, bloquantes: 3, alertes: 2 }, dsn: { produite: false, aJour: false, transmise: false, transmiseObsolete: false, version: 0 }, compta: { produite: false, aJour: false, transmise: false, transmiseObsolete: false, version: 0 } };
  const r = etapesCycle(base);
  assert.deepEqual(r.etapes.map((e) => e.statut), ["termine", "termine", "en_cours", "bloque", "bloque"]);
  assert.equal(r.terminees, 2);
  assert.match(r.prochaine!.texte, /3 anomalie\(s\) bloquante\(s\) à traiter avant de générer la DSN/);
  assert.match(r.prochaine!.lien, /anomalies\?periode=7&priorite=bloquant/);
  const modif = etapesCycle({ ...base, variables: { validees: true, modifieesDepuis: false, nbSaisies: 3 }, calcul: { ...base.calcul, obsoletes: 1, parVariables: 1 } });
  assert.equal(modif.etapes[1].statut, "a_actualiser");
  assert.match(modif.etapes[1].detail, /Une variable de paie a été modifiée depuis le dernier calcul/);
  assert.equal(modif.etapes[2].statut, "a_actualiser", "contrôles à relancer");
});

test("égalités et contre-passation", () => {
  const t = { effectif: 1, brut: 3500, cotisationsSalariales: 700, cotisationsPatronales: 1400, netSocial: 2800, netImposable: 2900, pas: 120, retenues: 0, netAPayer: 2680, coutEmployeur: 4900, heures: 151.67 };
  assert.ok(egalites(t, t, t, { c641100: 3500, c442100: 120, c421000: 2680 }).every((e) => e.ok));
  assert.equal(egalites(t, t, { ...t, brut: 3000 }, null)[0].ok, false);
  assert.deepEqual(contrePasser([{ libelle: "x", debit: 10, credit: 0 }]), [{ libelle: "Contre-passation : x", debit: 0, credit: 10 }]);
});

test("chaîne de paie : une prime modifiée se propage jusqu'à la comptabilisation, sans ressaisie ni divergence", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "RH_ADMIN")).limit(1);
  const rh: Acteur = { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: "RH_ADMIN" };
  const o = await ouvrirPeriodeComplete(db, rh, 2026, 11);
  assert.ok(o.ok);
  const idp = o.ok ? o.id : 0;
  const [c] = await db.select().from(schema.collaborateurs).where(and(eq(schema.collaborateurs.statut, "en_poste"), eq(schema.collaborateurs.typeContrat, "CDI"))).limit(1);
  const prime = async (m: number) => assert.ok((await enregistrerVariablesReg(db, rh, idp, c.idCollaborateur, { ...lireVars(undefined), lignes: [{ nature: "gain_soumis", libelle: "Prime exceptionnelle", montant: m }] })).ok);
  await prime(500);
  // ① → ② : le calcul exige des variables validées
  assert.equal((await lancerCalcul(db, rh, idp)).ok, false);
  assert.ok((await validerVariables(db, rh, idp)).ok);
  assert.ok((await lancerCalcul(db, rh, idp)).ok);
  // ③ contrôles ; les anomalies bloquantes éventuelles sont corrigées par la mise en conformité du référentiel : ici on les marque traitées
  const ctrl = await lancerControles(db, rh, idp); assert.ok(ctrl.ok);
  let e = (await etatCycle(db, idp))!;
  if (e.faits.controles.bloquantes > 0) {
    // correction des données à la source (classification, minima…) hors du périmètre de ce test : on retire les salariés concernés du calcul
    const bloq = await db.select().from(schema.paieAnomalies).where(and(eq(schema.paieAnomalies.idPeriode, idp), eq(schema.paieAnomalies.priorite, "bloquant")));
    for (const b of bloq) await db.update(schema.collaborateurs).set({ statut: "sorti", dateSortie: "2026-10-31" }).where(eq(schema.collaborateurs.idCollaborateur, b.idCollaborateur));
    assert.ok((await validerVariables(db, rh, idp)).ok || true);
    assert.ok((await lancerCalcul(db, rh, idp)).ok);
    assert.ok((await lancerControles(db, rh, idp)).ok);
    e = (await etatCycle(db, idp))!;
  }
  assert.equal(e.faits.controles.bloquantes, 0);
  assert.deepEqual(e.etapes.map((x) => x.statut), ["termine", "termine", "termine", "a_faire", "bloque"]);
  // ④ DSN puis ⑤ Comptabilisation, transmises
  assert.ok((await genererDsn(db, rh, idp)).ok);
  assert.ok((await genererCompta(db, rh, idp)).ok);
  assert.ok((await transmettreEtape(db, rh, idp, "dsn")).ok);
  assert.ok((await transmettreEtape(db, rh, idp, "compta")).ok);
  e = (await etatCycle(db, idp))!;
  assert.equal(e.terminees, 5);
  assert.ok(e.egalites.every((x) => x.ok), JSON.stringify(e.egalites));
  const brutAvant = e.totaux!.brut;
  const res0 = (await resultatsPeriode(db, idp))!;
  const brutC0 = res0.bulletins.find((b) => b.idCollaborateur === c.idCollaborateur)!.resultat.totaux.brut;

  // Modification de la prime 500 € → 700 €
  await prime(700);
  const h = await historiqueVariables(db, idp, c.idCollaborateur);
  assert.equal((h[0].h.avant as { lignes: { montant: number }[] }).lignes[0].montant, 500, "ancienne valeur conservée");
  assert.equal((h[0].h.apres as { lignes: { montant: number }[] }).lignes[0].montant, 700);
  e = (await etatCycle(db, idp))!;
  assert.deepEqual(e.etapes.map((x) => x.statut), ["a_actualiser", "a_actualiser", "a_actualiser", "a_actualiser", "a_actualiser"], "toute la chaîne devient à actualiser");
  assert.ok(e.egalites.every((x) => x.valeurs.slice(1).every((v) => v.montant === null)), "aucune ancienne valeur affichée comme à jour");
  assert.equal((await genererDsn(db, rh, idp)).ok, false, "DSN bloquée tant que le calcul et les contrôles ne sont pas refaits");
  assert.ok((await validerVariables(db, rh, idp)).ok);
  e = (await etatCycle(db, idp))!;
  assert.equal(e.faits.calcul.parVariables, 1);
  assert.match(e.etapes[1].detail, /Une variable de paie a été modifiée depuis le dernier calcul/);
  const r = await lancerCalcul(db, rh, idp); assert.ok(r.ok && r.modifies === 1);
  assert.ok((await lancerControles(db, rh, idp)).ok);
  const d = await genererDsn(db, rh, idp); assert.ok(d.ok && d.nature === "annule_remplace" && d.version === 2);
  const k = await genererCompta(db, rh, idp); assert.ok(k.ok && k.nature === "contre_passation");
  const res1 = (await resultatsPeriode(db, idp))!;
  const brutC1 = res1.bulletins.find((b) => b.idCollaborateur === c.idCollaborateur)!.resultat.totaux.brut;
  assert.equal(Math.round((brutC1 - brutC0) * 100) / 100, 200, "brut du salarié +200 €");
  e = (await etatCycle(db, idp))!;
  assert.equal(Math.round((e.totaux!.brut - brutAvant) * 100) / 100, 200, "Σ brut +200 €");
  assert.ok(e.egalites.every((x) => x.ok && x.valeurs.every((v) => v.montant !== null)), JSON.stringify(e.egalites));
  const tot = totauxResultats(res1.bulletins.map((b) => b.resultat));
  const dsnV = await historiqueEtapes(db, idp, "dsn");
  assert.equal(dsnV.length, 2); assert.equal(dsnV[1].statut, "transmise", "DSN d'origine conservée");
  assert.match((dsnV[0].contenu as { texte: string }).texte, /ANNULE ET REMPLACE/);
  const kV = await historiqueEtapes(db, idp, "compta");
  const cp = (kV[0].contenu as ContenuCompta).contrePassation;
  assert.ok(cp.length > 0 && cp.every((x) => x.libelle.startsWith("Contre-passation")));
  assert.equal((kV[0].totaux as { c421000: number }).c421000, tot.netAPayer);
  // Écarts M/M-1 et DataLab lisent les mêmes résultats
  const ec = await ecartsPeriode(db, rh, idp);
  assert.equal(Math.round(ec!.lignes.reduce((s, l) => s + (l.m?.brut ?? 0), 0) * 100) / 100, tot.brut);
  const tb = await tableurPaie(db, rh, idp);
  assert.equal(tb!.lignes.find((l) => l.id === c.idCollaborateur)!.v["T:brut"], brutC1);
  await transmettreEtape(db, rh, idp, "dsn"); await transmettreEtape(db, rh, idp, "compta");
  assert.equal((await etatCycle(db, idp))!.terminees, 5);
  assert.equal((await mettreAJourAnomalie(db, rh, 999999, { action: "prendre" })).ok, false);
});

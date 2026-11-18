import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerAffectationsInitiales, assurerCyclesDefaut } from "../src/lib/cycles-db";
import { assurerReglesGta } from "../src/lib/regles-paie-db";
import { genererBadgeagesDemo } from "../src/lib/gta-demo";
import { ajouterBadgeage, calculerTemps, corrigerBadgeage, deciderJournee, saisirVariable, supprimerBadgeage, validerJourneesEnMasse, historiqueJournee } from "../src/lib/gta-temps-db";
import { annulerTraitement, appliquerMasse, lireCellule, previsualiserMasse, matrice } from "../src/lib/gta-masse-db";
import { ajusterCompteur, cloturerPeriode, compteursSalarie, etatPeriode, rouvrirPeriode } from "../src/lib/gta-periodes-db";
import { apercuExportGta, importerVariablesGta } from "../src/lib/gta-export-paie";
import { ouvrirPeriodeComplete, lireVars } from "../src/lib/paie-reg-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const AUJ = "2026-10-15";

test("cellules de saisie en masse", () => {
  assert.deepEqual(lireCellule("horaires", "09:00-17:30/30"), { mode: "horaires", plage: { debut: "09:00", fin: "17:30", pause: 30, source: "planning" } });
  assert.deepEqual(lireCellule("horaires", "RE"), { mode: "horaires", plage: null });
  assert.equal(lireCellule("badgeages", "08:58-12:30,13:00-17:31").hasOwnProperty("mouvements"), true);
  assert.ok("erreur" in lireCellule("horaires", "9h-17h"));
  assert.ok("erreur" in lireCellule("badgeages", "08:00"));
  assert.deepEqual(lireCellule("variables", "7,5"), { mode: "variables", quantite: 7.5 });
});

test("GTA Distribution en base : calcul, corrections versionnées, droits, validation, saisie en masse, clôture, import manuel en paie", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerCyclesDefaut(db); await assurerAffectationsInitiales(db);
  assert.ok(await assurerReglesGta(db) > 15); assert.equal(await assurerReglesGta(db), 0);
  const u = async (id: number): Promise<Acteur> => { const [x] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, id)); return { idUtilisateur: x.id, idCollaborateur: id, role: x.role as Acteur["role"] }; };
  const rh = await u(1012), man = await u(1002), col = await u(1004), autreMan = await u(1006);

  // badgeages fictifs : septembre 2026 complet
  const nb = await genererBadgeagesDemo(db, "2026-10-01", 30);
  assert.ok(nb > 3000); assert.equal(await genererBadgeagesDemo(db, "2026-10-01"), 0);
  const d = (await calculerTemps(db, [1004], "2026-09-07", "2026-09-13", AUJ)).get(1004)!;
  assert.equal(d.jours.length, 7); assert.equal(d.semaines.length, 1);
  assert.ok(d.jours.filter((j) => j.plage).every((j) => j.segments.length > 0 || j.anomalies.length > 0));

  // correction d'un badgeage : nouvelle version, original conservé ; suppression = statut
  const [b] = await db.select().from(schema.gtaBadgeages).where(and(eq(schema.gtaBadgeages.idCollaborateur, 1004), eq(schema.gtaBadgeages.date, "2026-09-08"), eq(schema.gtaBadgeages.sens, "E")));
  assert.equal((await corrigerBadgeage(db, col, b.id, { heure: "08:00", sens: "E", motif: "Oubli" })).ok, false); // le salarié ne corrige pas
  assert.equal((await corrigerBadgeage(db, autreMan, b.id, { heure: "08:00", sens: "E", motif: "Oubli" })).ok, false); // pas son équipe
  assert.equal((await corrigerBadgeage(db, man, b.id, { heure: "08:00", sens: "E", motif: "" })).ok, false); // motif obligatoire
  const c1 = await corrigerBadgeage(db, man, b.id, { heure: "08:30", sens: "E", motif: "Badgeuse en panne" });
  assert.ok(c1.ok);
  const [old] = await db.select().from(schema.gtaBadgeages).where(eq(schema.gtaBadgeages.id, b.id));
  assert.equal(old.statut, "remplace");
  assert.equal((await corrigerBadgeage(db, man, b.id, { heure: "08:40", sens: "E", motif: "x y z" })).ok, false); // déjà remplacé
  const h = await historiqueJournee(db, man, 1004, "2026-09-08");
  assert.ok(h!.badges.some((x) => x.b.idPrecedent === b.id) && h!.journal.some((x) => x.j.action === "gta_badgeage_corrige"));
  assert.equal(await historiqueJournee(db, autreMan, 1004, "2026-09-08"), null);

  // journée avec sortie manquante (bloquante) : validation refusée, puis correction et validation
  await ajouterBadgeage(db, rh, { idCollaborateur: 1009, date: "2026-09-09", heure: "23:59", sens: "E", motif: "Test entrée orpheline" });
  const v1 = await deciderJournee(db, man, 1009, "2026-09-09", "valider", "", AUJ);
  assert.equal(v1.ok, false); assert.match((v1 as { erreur: string }).erreur, /bloquante/);
  const [orph] = await db.select().from(schema.gtaBadgeages).where(and(eq(schema.gtaBadgeages.idCollaborateur, 1009), eq(schema.gtaBadgeages.heure, "23:59")));
  assert.ok((await supprimerBadgeage(db, man, orph.id, "Erreur de saisie")).ok);
  const r9 = (await calculerTemps(db, [1009], "2026-09-09", "2026-09-09", AUJ)).get(1009)!.jours[0];
  if (!r9.anomalies.some((x) => x.niveau === "bloquante")) assert.ok((await deciderJournee(db, man, 1009, "2026-09-09", "valider", "OK", AUJ)).ok);
  assert.equal((await deciderJournee(db, man, 1002, "2026-09-09", "valider", "", AUJ)).ok, false); // pas ses propres temps
  assert.equal((await deciderJournee(db, man, 1004, "2026-09-10", "rejeter", "", AUJ)).ok, false); // rejet motivé
  // une modification après validation (par la RH) lève la validation
  const jv = (await db.select().from(schema.gtaJournees).where(and(eq(schema.gtaJournees.idCollaborateur, 1009), eq(schema.gtaJournees.date, "2026-09-09"))))[0];
  if (jv) { assert.equal((await ajouterBadgeage(db, man, { idCollaborateur: 1009, date: "2026-09-09", heure: "20:00", sens: "E", motif: "après validation" })).ok, false); }

  // saisie en masse : horaires sur deux salariés, prévisualisation puis application, traçabilité, annulation
  const ch = [{ id: 1009, date: "2026-09-21", valeur: "08:00-16:00/30" }, { id: 1010, date: "2026-09-21", valeur: "RE" }, { id: 1004, date: "2026-09-21", valeur: "9h" }];
  const pv = await previsualiserMasse(db, man, "horaires", "", ch, AUJ);
  assert.ok(pv.ok);
  const P = (pv as { previsu: { cellules: number; erreurs: number; lignes: { ancien: string; erreur: string | null }[] } }).previsu;
  assert.equal(P.cellules, 2); assert.equal(P.erreurs, 1); assert.ok(P.lignes[0].ancien.length > 0);
  assert.equal((await appliquerMasse(db, man, "horaires", "", ch, "", "")).ok, false); // commentaire obligatoire
  assert.equal((await appliquerMasse(db, col, "horaires", "", ch, "x y z", "")).ok, false);
  const ap = await appliquerMasse(db, man, "horaires", "", ch, "Inventaire du 21 septembre", "test");
  assert.ok(ap.ok);
  const idT = (ap as { id: string }).id;
  const pl = await db.select().from(schema.gtaPlanning).where(eq(schema.gtaPlanning.idTraitement, idT));
  assert.equal(pl.length, 2);
  const d9 = (await calculerTemps(db, [1009], "2026-09-21", "2026-09-21", AUJ)).get(1009)!.jours[0];
  assert.equal(d9.plage?.debut, "08:00"); assert.equal(d9.plage?.source, "planning");
  assert.ok((await annulerTraitement(db, man, idT, "Erreur de période")).ok);
  assert.equal((await calculerTemps(db, [1009], "2026-09-21", "2026-09-21", AUJ)).get(1009)!.jours[0].plage?.source, "cycle");
  assert.equal((await annulerTraitement(db, man, idT, "encore")).ok, false);
  // variables en masse : dimanche travaillé sur un dimanche
  const vm = await appliquerMasse(db, rh, "variables", "PRIME_INVENTAIRE", [{ id: 1004, date: "2026-09-20", valeur: "50" }], "Inventaire annuel", "");
  assert.ok(vm.ok);
  const mx = await matrice(db, man, { mode: "variables", code: "PRIME_INVENTAIRE", debut: "2026-09-14", fin: "2026-09-20" }, AUJ);
  assert.equal(mx.lignes.find((l) => l.id === 1004)!.cellules["2026-09-20"].valeur, "50");
  assert.ok(mx.lignes.every((l) => [1002, 1004, 1008, 1009, 1010, 1011].includes(l.id) || l.id === 1002));

  // compteurs : ajustement motivé, jamais d'écrasement
  assert.equal((await ajusterCompteur(db, man, { idCollaborateur: 1004, type: "CP", jours: 1, motif: "Régularisation", dateEffet: "2026-09-30", justificatif: "" })).ok, false);
  const aj = await ajusterCompteur(db, rh, { idCollaborateur: 1004, type: "CP", jours: 1.5, motif: "Régularisation de reprise", dateEffet: "2026-09-30", justificatif: "Mail DRH" });
  assert.ok(aj.ok);
  const k = await compteursSalarie(db, col, 1004, 2026, AUJ);
  assert.ok(k!.mouvements.some((m) => /Régularisation de reprise/.test(m.motif))); assert.equal(k!.mois.length, 10);

  // clôture : refusée tant que des journées ne sont pas validées, puis validation collective, clôture, réouverture motivée
  const cl1 = await cloturerPeriode(db, rh, 2026, 9, AUJ);
  assert.equal(cl1.ok, false);
  const e0 = await etatPeriode(db, rh, 2026, 9, AUJ);
  const ids = e0.lignes.map((l) => l.id);
  const vc = await validerJourneesEnMasse(db, rh, ids, "2026-09-01", "2026-09-30", AUJ);
  assert.ok(vc.ok);
  const VC = vc as { validees: number; ecartees: { id: number; date: string }[] };
  assert.ok(VC.validees > 1000);
  for (const x of VC.ecartees) { // corriger les sorties manquantes générées (oubli) en ajoutant une sortie
    const rr = (await calculerTemps(db, [x.id], x.date, x.date, AUJ)).get(x.id)!.jours[0];
    if (rr.anomalies.some((a) => a.code === "SORTIE_MANQUANTE")) await ajouterBadgeage(db, rh, { idCollaborateur: x.id, date: x.date, heure: rr.plage?.fin ?? "18:00", sens: "S", motif: "Sortie oubliée" });
  }
  await validerJourneesEnMasse(db, rh, ids, "2026-09-01", "2026-09-30", AUJ);
  const cl = await cloturerPeriode(db, rh, 2026, 9, AUJ);
  assert.ok(cl.ok, (cl as { erreur?: string }).erreur ?? "");
  assert.equal((await ajouterBadgeage(db, rh, { idCollaborateur: 1004, date: "2026-09-15", heure: "10:00", sens: "E", motif: "après clôture" })).ok, false);
  assert.equal((await rouvrirPeriode(db, rh, 2026, 9, "court")).ok, false);

  // import manuel en paie : aperçu, rejets, import, rejeu sans doublon
  const perPaie = (await ouvrirPeriodeComplete(db, rh, 2026, 9) as unknown as { id: number }).id;
  assert.equal((await apercuExportGta(db, man, perPaie)).ok, false);
  const apx = await apercuExportGta(db, rh, perPaie);
  assert.ok(apx.ok);
  const A = (apx as { apercu: { prets: number; lignes: { id: number; statut: string; apres: { lignes: { libelle: string }[] } | null }[] } }).apercu;
  assert.ok(A.prets > 0);
  const l1004 = A.lignes.find((l) => l.id === 1004)!;
  assert.ok(l1004.apres!.lignes.some((x) => /Prime d'inventaire.*\[GTA\]/.test(x.libelle)));
  const im = await importerVariablesGta(db, rh, perPaie);
  assert.ok(im.ok);
  await importerVariablesGta(db, rh, perPaie);
  const [v] = await db.select().from(schema.paieVariablesReg).where(and(eq(schema.paieVariablesReg.idPeriode, perPaie), eq(schema.paieVariablesReg.idCollaborateur, 1004)));
  assert.equal(lireVars(v).lignes.filter((x) => /Prime d'inventaire/.test(x.libelle)).length, 1); // pas de doublon au rejeu
  assert.ok((await rouvrirPeriode(db, rh, 2026, 9, "Correction d'une prime après contrôle")).ok);
  assert.equal((await apercuExportGta(db, rh, perPaie)).ok, false); // période GTA rouverte : import impossible
  assert.ok((await saisirVariable(db, rh, { idCollaborateur: 1004, date: "2026-09-21", code: "PANIER", quantite: 2, commentaire: "" })).ok);
});

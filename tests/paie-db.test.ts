import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq, and } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { ouvrirPeriode, enregistrerVariables, importerAbsencesGta, validerPeriode, bulletinsDe, masseSalariale, exportMasseCsv, getParamPaie, setParamPaie, personnesPayables, preparation } from "../src/lib/paie-db";
import { lireDocument } from "../src/lib/adp-db";
import { soumettreDemande, deciderDemande, type Acteur } from "../src/lib/gta-db";
import { PARAM_PAIE_DEFAUT, VARIABLES_VIDES } from "../src/lib/paie";
import type { Db } from "../src/db/connect";

const { utilisateurs, collaborateurs, paieBulletins, paiePeriodes, documents } = schema;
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
const id = (r: { ok: boolean }) => (r as unknown as { id: number }).id;

test("période : ouverture, doublon, droits, bornes", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  assert.equal((await ouvrirPeriode(db, col, 2026, 10)).ok, false);
  assert.equal((await ouvrirPeriode(db, rh, 2026, 13)).ok, false);
  assert.equal((await ouvrirPeriode(db, rh, 1999, 1)).ok, false);
  assert.equal((await ouvrirPeriode(db, rh, 2026, 10)).ok, true);
  const d = await ouvrirPeriode(db, rh, 2026, 10);
  assert.equal(d.ok, false); assert.match((d as { erreur: string }).erreur, /existe déjà/);
});

test("personnes payées : pas de freelance, pas de contrat échu avant le mois, pas d'embauche future", async () => {
  const db = await base();
  const oct = await personnesPayables(db, 2026, 10);
  assert.ok(oct.length > 0 && oct.every((c) => c.typeContrat !== "Freelance"));
  assert.ok(oct.every((c) => c.dateEmbauche <= "2026-10-31" && (c.dateFinContrat === null || c.dateFinContrat >= "2026-10-01")));
  const avant = await personnesPayables(db, 2000, 1);
  assert.equal(avant.length, 0, "personne n'était embauché en 2000 sauf données du fichier");
});

test("variables : contrôles puis validation de la période", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  const p = id(await ouvrirPeriode(db, rh, 2026, 10));
  const payables = await personnesPayables(db, 2026, 10);
  const cible = payables.find((c) => c.typeContrat === "CDI")!.idCollaborateur;
  const v = { ...VARIABLES_VIDES };
  assert.equal((await enregistrerVariables(db, col, p, cible, v)).ok, false, "réservé RH");
  assert.equal((await enregistrerVariables(db, rh, p, cible, { ...v, hsNombre: -1 })).ok, false);
  assert.equal((await enregistrerVariables(db, rh, p, cible, { ...v, hsNombre: 999 })).ok, false);
  assert.equal((await enregistrerVariables(db, rh, p, cible, { ...v, primeMontant: 100 })).ok, false, "libellé obligatoire");
  assert.equal((await enregistrerVariables(db, rh, p, cible, { ...v, absNonRemJours: 40 })).ok, false);
  assert.equal((await enregistrerVariables(db, rh, p, cible, { ...v, hsNombre: NaN })).ok, false);
  const freelance = (await db.select().from(collaborateurs).where(eq(collaborateurs.typeContrat, "Freelance")))[0];
  assert.equal((await enregistrerVariables(db, rh, p, freelance.idCollaborateur, v)).ok, false, "freelance non payé");
  assert.equal((await enregistrerVariables(db, rh, p, cible, { ...v, hsNombre: 10, hsMajoration: 25, primeMontant: 200, primeLibelle: "Prime test" })).ok, true);

  assert.equal((await validerPeriode(db, col, p)).ok, false, "validation réservée RH");
  const r = await validerPeriode(db, rh, p);
  assert.equal(r.ok, true);
  assert.equal((r as { bulletins: number }).bulletins, payables.length);
  // verrous
  assert.equal((await validerPeriode(db, rh, p)).ok, false, "pas de double validation");
  assert.equal((await enregistrerVariables(db, rh, p, cible, v)).ok, false, "variables figées après validation");
  assert.equal((await importerAbsencesGta(db, rh, p)).ok, false);

  // bulletin : lignes, cohérence, archivage dans le dossier
  const [b] = await db.select().from(paieBulletins).where(eq(paieBulletins.idCollaborateur, cible));
  const lignes = b.lignes as { code: string }[];
  assert.ok(lignes.some((l) => l.code === "HS") && lignes.some((l) => l.code === "PRI"));
  assert.equal(Math.round((Number(b.brutTotal) - Number(b.cotisationsSalariales) - Number(b.mutuelle)) * 100), Math.round(Number(b.netAPayer) * 100), "net = brut − cotisations − mutuelle");
  assert.equal(Math.round((Number(b.brutTotal) + Number(b.cotisationsPatronales)) * 100), Math.round(Number(b.coutEmployeur) * 100), "coût = brut + patronales");
  const doc = await lireDocument(db, rh, b.idDocument!);
  assert.equal(doc!.contenu.subarray(0, 5).toString(), "%PDF-");
  assert.equal(doc!.categorie, "Bulletin de paie");
  const moi = await acteur(db, cible);
  assert.ok(await lireDocument(db, moi, b.idDocument!), "le salarié lit son bulletin");
  const mgr = (await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, cible)))[0].idManager;
  if (mgr) assert.equal(await lireDocument(db, await acteur(db, mgr), b.idDocument!), null, "le manager ne lit pas le bulletin");
});

test("bulletins figés : changer les paramètres ensuite ne les modifie pas", async () => {
  const db = await base(); const rh = await acteur(db, 1012);
  const p = id(await ouvrirPeriode(db, rh, 2026, 10));
  await validerPeriode(db, rh, p);
  const avant = (await db.select().from(paieBulletins).where(eq(paieBulletins.idPeriode, p))).map((b) => b.netAPayer);
  assert.equal((await setParamPaie(db, rh, { ...PARAM_PAIE_DEFAUT, tauxSalarial: 30 })).ok, true);
  const apres = (await db.select().from(paieBulletins).where(eq(paieBulletins.idPeriode, p))).map((b) => b.netAPayer);
  assert.deepEqual(avant, apres);
  assert.equal((await getParamPaie(db)).tauxSalarial, 30);
  const [per] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, p));
  assert.equal((per.parametres as { tauxSalarial: number }).tauxSalarial, 22, "paramètres d'origine conservés avec la période");
});

test("paramètres : droits et validation", async () => {
  const db = await base(); const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  assert.equal((await setParamPaie(db, col, PARAM_PAIE_DEFAUT)).ok, false);
  assert.equal((await setParamPaie(db, rh, { ...PARAM_PAIE_DEFAUT, tauxPatronal: 150 })).ok, false);
  assert.equal((await getParamPaie(db)).tauxPatronal, 42);
});

test("import GTA : absences non rémunérées validées uniquement, au prorata du mois", async () => {
  const db = await base(); const rh = await acteur(db, 1012), mgr = await acteur(db, 1002);
  const col = await acteur(db, 1004);
  // 1004 : absence non rémunérée du 28 au 30 octobre 2026 (3 jours ouvrés : mer. jeu. ven.) → validée par son manager 1002
  const d = await soumettreDemande(db, { idCollaborateur: 1004, type: "Absence non rémunérée", dateDebut: "2026-10-28", dateFin: "2026-10-30" });
  assert.equal(d.ok, true);
  const p = id(await ouvrirPeriode(db, rh, 2026, 10));
  assert.equal((await importerAbsencesGta(db, rh, p) as { jours: number }).jours, 0, "demande non validée : ignorée");
  await deciderDemande(db, (d as unknown as { id: number }).id, mgr, "validee");
  // 1004 est-il payable en octobre 2026 ?
  const ok = (await personnesPayables(db, 2026, 10)).some((c) => c.idCollaborateur === 1004);
  const r = await importerAbsencesGta(db, rh, p) as { personnes: number; jours: number };
  assert.equal(r.jours, ok ? 3 : 0);
  if (ok) {
    const prep = await preparation(db, p);
    assert.equal(prep!.lignes.find((l) => l.c.idCollaborateur === 1004)!.variables.absNonRemJours, 3);
    await validerPeriode(db, rh, p);
    const [b] = await db.select().from(paieBulletins).where(and(eq(paieBulletins.idPeriode, p), eq(paieBulletins.idCollaborateur, 1004)));
    const abs = (b.lignes as { code: string; montant: number }[]).find((l) => l.code === "ABS")!;
    const c = (await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, 1004)))[0];
    assert.equal(abs.montant, -Math.round(Number(c.salaireBrutMensuel) * Number(c.tauxTempsTravail) * 3 / 22 * 100) / 100, "22 jours ouvrés en octobre 2026");
  }
  void col;
});

test("historique, masse salariale, variation N / N-1 et export CSV", async () => {
  const db = await base(); const rh = await acteur(db, 1012), mgr = await acteur(db, 1002), col = await acteur(db, 1004);
  const p9 = id(await ouvrirPeriode(db, rh, 2026, 9)), p10 = id(await ouvrirPeriode(db, rh, 2026, 10));
  assert.equal(await masseSalariale(db, rh, 2026, 10), null, "pas de données tant que non validée");
  await validerPeriode(db, rh, p9);
  await enregistrerVariables(db, rh, p10, (await personnesPayables(db, 2026, 10))[0].idCollaborateur, { ...VARIABLES_VIDES, primeMontant: 1000, primeLibelle: "Prime" });
  await validerPeriode(db, rh, p10);
  const m = (await masseSalariale(db, rh, 2026, 10))!;
  assert.ok(m.brut > 0 && m.cout > m.brut && m.net < m.brut);
  assert.equal(m.parService.reduce((s, g) => s + g.brut, 0).toFixed(2), m.brut.toFixed(2), "services = total");
  assert.equal(m.parService.reduce((s, g) => s + g.effectif, 0), m.effectif);
  assert.equal(m.precedent!.mois, 9);
  assert.ok(m.precedent!.variationBrut! > 0, "la prime de 1000 € augmente la masse");
  assert.equal(m.serie.length, 12); assert.equal(m.serie[11].mois, 10); assert.ok(m.serie[10].brut > 0 && m.serie[0].brut === 0);
  assert.equal(await masseSalariale(db, mgr, 2026, 10), null); assert.equal(await masseSalariale(db, col, 2026, 10), null);

  const csv = (await exportMasseCsv(db, rh, 2026, 10))!;
  assert.ok(csv.startsWith("﻿periode;matricule;nom;prenom;service"));
  const l = csv.trim().split("\r\n");
  assert.equal(l.length - 1, m.effectif);
  assert.ok(l.slice(1).every((x) => x.split(";").length === 13 && x.startsWith("2026-10;")));
  assert.match(l[1], /;\d+,\d{2};\d+,\d{2};\d+,\d{2};\d+,\d{2};\d+,\d{2};\d+,\d{2}$/, "virgule décimale");
  assert.equal(await exportMasseCsv(db, mgr, 2026, 10), null);
  assert.equal(await exportMasseCsv(db, rh, 2026, 3), null);

  // historique individuel : RH et salarié, pas le manager
  const h = await bulletinsDe(db, rh, 1004);
  assert.deepEqual(h.map((x) => x.mois), [10, 9]);
  assert.equal((await bulletinsDe(db, col, 1004)).length, 2);
  assert.equal((await bulletinsDe(db, mgr, 1004)).length, 0);
  assert.equal((await bulletinsDe(db, await acteur(db, 1001), 1004)).length, 0);
  assert.ok(h[0].net < h[0].brut);
  void documents;
});

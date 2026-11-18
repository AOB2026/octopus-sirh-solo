import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerAffectationsInitiales, assurerCyclesDefaut } from "../src/lib/cycles-db";
import { assurerReglesGta } from "../src/lib/regles-paie-db";
import { construireVolet, assurerActualitesDemo, publierActualite } from "../src/lib/volet-db";
import { ecrirePreferences } from "../src/lib/preferences";
import { OFFRES_CE } from "../src/lib/ce";
import type { Db } from "../src/db/connect";

const AUJ = "2026-10-15";

test("volet droit : CSE, planning sur deux jours, actualités filtrées par abonnement, publication réservée à la RH", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerCyclesDefaut(db); await assurerAffectationsInitiales(db); await assurerReglesGta(db);
  assert.equal(await assurerActualitesDemo(db, AUJ), 6); assert.equal(await assurerActualitesDemo(db, AUJ), 0);
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "COLLABORATEUR")).limit(1);
  const a = { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: "COLLABORATEUR" as const };
  const v = await construireVolet(db, a, AUJ);
  assert.equal(v.ce.length, OFFRES_CE.length);
  assert.ok(OFFRES_CE.every((o) => o.prixCe < o.prixPublic));
  assert.equal(v.planning.length, 2); assert.ok(v.planning[0].libelle.startsWith("Aujourd'hui")); assert.ok(v.planning.every((p) => p.lignes.length >= 1));
  assert.ok(v.actualites.some((x) => x.etiquette.startsWith("Sécurité")));
  assert.equal(v.ouvert, true);
  await ecrirePreferences(db, u.id, { abonnements: ["seminaires"], voletDroit: false });
  const v2 = await construireVolet(db, a, AUJ);
  assert.ok(v2.actualites.length > 0 && v2.actualites.every((x) => x.etiquette.startsWith("Séminaires")));
  assert.equal(v2.ouvert, false);
  await ecrirePreferences(db, u.id, { abonnements: [] });
  assert.equal((await construireVolet(db, a, AUJ)).actualites.length, 0);
  // publication
  assert.equal((await publierActualite(db, a, { theme: "actualites", titre: "Titre test", resume: "Résumé test", contenu: "", dateEvenement: null }, AUJ)).ok, false);
  const [rh] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, "RH_ADMIN")).limit(1);
  const arh = { idUtilisateur: rh.id, idCollaborateur: rh.idCollaborateur, role: "RH_ADMIN" as const };
  assert.equal((await publierActualite(db, arh, { theme: "postes", titre: "Titre test", resume: "Résumé test", contenu: "", dateEvenement: null }, AUJ)).ok, false);
  assert.equal((await publierActualite(db, arh, { theme: "securite", titre: "Titre test", resume: "Résumé test", contenu: "", dateEvenement: "15/10" }, AUJ)).ok, false);
  const r = await publierActualite(db, arh, { theme: "securite", titre: "Nouveaux extincteurs", resume: "Contrôle annuel effectué", contenu: "Détail", dateEvenement: "2026-11-02" }, AUJ);
  assert.ok(r.ok);
  await ecrirePreferences(db, u.id, { abonnements: ["securite"] });
  assert.ok((await construireVolet(db, a, AUJ)).actualites.some((x) => x.titre === "Nouveaux extincteurs"));
});

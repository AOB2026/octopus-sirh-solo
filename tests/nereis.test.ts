import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { getEntreprise, renommerEntrepriseNereis, setEntreprise } from "../src/lib/parametres";
import { SOCIETES, societe, societeActuelle } from "../src/lib/organisation";
import type { Db } from "../src/db/connect";

async function base(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return db as unknown as Db;
}

test("Nereis : sociétés et anciens filtres enregistrés", () => {
  assert.deepEqual([...SOCIETES], ["Nereis Distribution", "Nereis Logistique"]);
  assert.equal(societe("LOG"), "Nereis Logistique");
  assert.equal(societe("RH"), "Nereis Distribution");
  assert.equal(societeActuelle("Octopus Logistique"), "Nereis Logistique");
  assert.equal(societeActuelle("Nereis Distribution"), "Nereis Distribution");
});

test("Nereis : nom par défaut et renommage unique de l'ancien nom", async () => {
  const db = await base();
  assert.equal((await getEntreprise(db)).nom, "Nereis (société fictive)");
  const e = await getEntreprise(db);
  await setEntreprise(db, { ...e, nom: "Octopus Distribution (société fictive)" });
  assert.equal(await renommerEntrepriseNereis(db), true);
  assert.equal((await getEntreprise(db)).nom, "Nereis (société fictive)");
  const j = await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "entreprise_renommee"));
  assert.equal(j.length, 1);
  // Deuxième passage : rien ne bouge, même si le nom a été remis à la main
  await setEntreprise(db, { ...e, nom: "Octopus Distribution (société fictive)" });
  assert.equal(await renommerEntrepriseNereis(db), false);
  assert.equal((await getEntreprise(db)).nom, "Octopus Distribution (société fictive)");
});

test("Nereis : un nom personnalisé par les RH est conservé", async () => {
  const db = await base();
  const e = await getEntreprise(db);
  await setEntreprise(db, { ...e, nom: "Ma société" });
  assert.equal(await renommerEntrepriseNereis(db), false);
  assert.equal((await getEntreprise(db)).nom, "Ma société");
});

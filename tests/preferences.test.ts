import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/db/schema";
import { ecrirePreferences, lirePreferences, PREF_DEFAUT } from "../src/lib/preferences";
import { t } from "../src/lib/i18n";
import type { Db } from "../src/db/connect";

test("préférences personnelles : valeurs par défaut, contrôles, mise à jour partielle", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  const [u] = await db.insert(schema.utilisateurs).values({ email: "x@y.fr", motDePasseHash: "h", role: "COLLABORATEUR" }).returning();
  assert.deepEqual(await lirePreferences(db, u.id), PREF_DEFAUT);
  assert.equal((await ecrirePreferences(db, u.id, { langue: "de" as never })).ok, false);
  assert.equal((await ecrirePreferences(db, u.id, { photo: "javascript:alert(1)" })).ok, false);
  assert.equal((await ecrirePreferences(db, u.id, { favoris: ["https://pirate.example"] })).ok, false);
  assert.ok((await ecrirePreferences(db, u.id, { favoris: ["/calendrier"], langue: "en", photo: "data:image/jpeg;base64,AAAA" })).ok);
  assert.ok((await ecrirePreferences(db, u.id, { groupesReplies: ["talents"] })).ok);
  const p = await lirePreferences(db, u.id);
  assert.deepEqual(p.favoris, ["/calendrier"]); assert.equal(p.langue, "en"); assert.deepEqual(p.groupesReplies, ["talents"]); assert.ok(p.photo);
  assert.equal(t("en", "Accueil"), "Home"); assert.equal(t("fr", "Accueil"), "Accueil"); assert.equal(t("en", "Inconnu"), "Inconnu");
});

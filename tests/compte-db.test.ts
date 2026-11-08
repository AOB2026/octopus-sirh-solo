import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { changerMotDePasse, compteVerrouille, erreurNouveauMotDePasse, ECHECS_MAX, FENETRE_MS } from "../src/lib/compte-db";
import { verifierMotDePasse } from "../src/lib/password";
import type { Db } from "../src/db/connect";

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  return db;
}

test("règles du nouveau mot de passe", () => {
  assert.ok(erreurNouveauMotDePasse("court1", "x"));
  assert.ok(erreurNouveauMotDePasse("uniquementlettres", "x"));
  assert.ok(erreurNouveauMotDePasse("1234567890123", "x"));
  assert.ok(erreurNouveauMotDePasse("MotDePasse2026", "MotDePasse2026"));
  assert.equal(erreurNouveauMotDePasse("Solide-Passe-2026", "Initial!2026"), null);
});

test("changement de mot de passe : ancien vérifié, drapeau levé, ancien mot de passe invalide", async () => {
  const db = await base();
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, 1001));
  assert.equal(u.mdpAChanger, true, "les comptes importés doivent changer leur mot de passe");
  assert.equal((await changerMotDePasse(db, u.id, "mauvais", "Solide-Passe-2026")).ok, false);
  assert.equal((await changerMotDePasse(db, u.id, "Initial!2026", "faible")).ok, false);
  assert.equal((await changerMotDePasse(db, u.id, "Initial!2026", "Solide-Passe-2026")).ok, true);
  const [apres] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.id, u.id));
  assert.equal(apres.mdpAChanger, false);
  assert.equal(await verifierMotDePasse("Solide-Passe-2026", apres.motDePasseHash), true);
  assert.equal(await verifierMotDePasse("Initial!2026", apres.motDePasseHash), false);
  assert.equal(apres.motDePasseHash.includes("Solide"), false);
});

test("verrouillage : 5 échecs en 15 minutes sur la même adresse, levé après la fenêtre", async () => {
  const db = await base();
  const echec = (email: string) => db.insert(schema.journalAudit).values({ action: "connexion_echec", objet: email });
  for (let i = 0; i < ECHECS_MAX - 1; i++) await echec("a@x.fr");
  assert.equal(await compteVerrouille(db, "a@x.fr"), false);
  await echec("a@x.fr");
  assert.equal(await compteVerrouille(db, "a@x.fr"), true);
  assert.equal(await compteVerrouille(db, "b@x.fr"), false, "une autre adresse n'est pas touchée");
  assert.equal(await compteVerrouille(db, "a@x.fr", new Date(Date.now() + FENETRE_MS + 60_000)), false, "levé après 15 minutes");
});

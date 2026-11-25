import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { articlesContrat } from "../src/lib/entree";
import { assurerPostesDepuisCollaborateurs, creerContrat, genererLienInfos, lireContrat, postesAPourvoir, redigerContrat, responsables, retablirTexteContrat, soumettreInfos } from "../src/lib/entree-db";
import type { Db } from "../src/db/connect";

const C = { prenom: "A", nom: "B", typeContrat: "CDI", dateDebut: "2027-01-04", dateFin: null, dateNaissance: "1990-01-01", salaireBrut: "2200", tauxTemps: "1", periodeEssai: "2 mois", infosSalarie: null };
const P = { code: "X-1", intitule: "Vendeur", codeService: "VENTES", etablissement: "Magasin", niveauClassification: "Employé N2", csp: "Employé" };

test("texte du contrat : passages rédigés à la main et clauses particulières", () => {
  const t = articlesContrat({ ...C, texteModifie: { articles: { "Article 7 - Dispositions diverses": "Texte libre." }, clauses: "Télétravail." } }, P, { nom: "Octo", adresse: "Paris" });
  assert.equal(t.articles.length, 8); assert.equal(t.articles[6].texte, "Texte libre."); assert.ok(t.articles[6].modifie);
  assert.equal(t.articles[7].titre, "Article 8 - Clauses particulières"); assert.ok(!t.articles[0].modifie); assert.ok(!t.preambuleModifie);
});

test("rédaction directe, lien complet dans le courriel, une personne par étape, remerciement avec la RH en charge", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerPostesDepuisCollaborateurs(db);
  const us = await db.select().from(schema.utilisateurs);
  const rhU = us.find((u) => u.role === "RH_ADMIN")!, rh = { idUtilisateur: rhU.id, idCollaborateur: rhU.idCollaborateur, role: "RH_ADMIN" as const };
  const ouvert = (await postesAPourvoir(db))[0];
  const c = await creerContrat(db, rh, ouvert.p.id, null, { prenom: "Awa", nom: "Diallo", emailPerso: "awa@exemple.fr", dateNaissance: null, typeContrat: "CDI", dateDebut: "2027-01-04", dateFin: null, salaireBrut: 2200, tauxTemps: 1 }, "2026-11-20");
  assert.ok(c.ok); const id = c.ok ? c.id : 0;
  // Une personne nommée par étape
  for (const statut of ["creation", "attente_rh", "attente_manager", "attente_rrh", "signe"]) {
    const r = await responsables(db, { statut, idPoste: ouvert.p.id, idRhEnCharge: rhU.id });
    assert.ok(r.ids.length <= 1 && !r.noms.includes(","), `${statut} : ${r.noms}`);
  }
  assert.match((await responsables(db, { statut: "attente_rrh", idPoste: ouvert.p.id, idRhEnCharge: rhU.id })).noms, /\(RRH\)$/);
  assert.equal((await responsables(db, { statut: "attente_salarie", idPoste: ouvert.p.id, idRhEnCharge: rhU.id, prenom: "Awa", nom: "DIALLO" })).noms, "Awa DIALLO");
  // Rédaction directe
  let l = await lireContrat(db, rh, id);
  const t0 = articlesContrat(l!.c, l!.p, { nom: "Octopus", adresse: "Paris" });
  const articles = Object.fromEntries(t0.articles.map((a) => [a.titre, a.texte]));
  assert.equal((await redigerContrat(db, rh, id, { preambule: t0.preambule, articles: { ...articles, "Article 6 - Lieu de travail": "" }, clauses: "" })).ok, false, "article vide refusé");
  const r = await redigerContrat(db, rh, id, { preambule: "Préambule libre.", articles: { ...articles, "Article 6 - Lieu de travail": "Lieu : Vélizy." }, clauses: "Télétravail un jour par semaine." });
  assert.ok(r.ok); assert.equal(r.ok && r.n, 3);
  l = await lireContrat(db, rh, id);
  assert.deepEqual(Object.keys(l!.c.texteModifie!.articles!), ["Article 6 - Lieu de travail"], "seuls les passages modifiés sont conservés");
  // Lien complet dans le courriel
  const lien = await genererLienInfos(db, rh, id, true, "Bonjour,\n\n{lien}\n\nÀ bientôt", new Date(), "https://octopus.exemple");
  assert.ok(lien.ok); const jeton = lien.ok ? lien.lien.split("/").pop()! : "";
  l = await lireContrat(db, rh, id);
  assert.match(l!.c.courriels.at(-1)!.corps, new RegExp(`Bonjour,\\n\\nhttps://octopus\\.exemple/embauche/${jeton}\\n\\nÀ bientôt`));
  // Informations du futur salarié : remerciement nominatif, préambule régénéré
  const corps = "2960399352123", nir = corps + String(97 - Number(BigInt(corps) % 97n)).padStart(2, "0");
  const s = await soumettreInfos(db, jeton, { nationalite: "Française", dateNaissance: "1996-03-14", lieuNaissance: "Dakar, Sénégal", nir, telephone: "0612345678", adresse: "3 rue des Lilas", codePostal: "78140", ville: "Vélizy", urgenceNom: "Mamadou Diallo", urgenceLien: "Parent", urgenceTelephone: "0611223344", urgenceEmail: "m.diallo@exemple.fr", situationFamiliale: "Célibataire" }, [], "2026-11-20");
  assert.ok(s.ok); assert.ok(s.ok && s.contact && /@/.test(s.contact.email) && s.contact.nom.length > 3);
  l = await lireContrat(db, rh, id);
  const t1 = articlesContrat(l!.c, l!.p, { nom: "Octopus", adresse: "Paris" });
  assert.match(t1.preambule, /Dakar/); assert.equal(t1.articles[5].texte, "Lieu : Vélizy."); assert.match(t1.articles.at(-1)!.texte, /Télétravail/);
  assert.ok((await retablirTexteContrat(db, rh, id)).ok); l = await lireContrat(db, rh, id); assert.equal(l!.c.texteModifie?.articles, undefined); assert.match(l!.c.texteModifie?.clauses ?? "", /Télétravail/, "lot 72 : clauses conservées");
});

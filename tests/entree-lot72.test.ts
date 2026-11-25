import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { articlesContrat, MODELES_CLAUSES } from "../src/lib/entree";
import { annulerRetablissement, assurerPostesDepuisCollaborateurs, creerContrat, genererLienInfos, lireContrat, postesAPourvoir, redigerContrat, retablirTexteContrat, soumettreInfos } from "../src/lib/entree-db";
import { collaborateursSansCompte, creerCompteCollaborateur } from "../src/lib/compte-db";
import { genererReglementPdf } from "../src/lib/reglement-interieur";
import { encartsSignature } from "../src/lib/signature-image";
import type { Db } from "../src/db/connect";
import { getEntreprise } from "../src/lib/parametres";

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerPostesDepuisCollaborateurs(db);
  const rhU = (await db.select().from(schema.utilisateurs)).find((u) => u.role === "RH_ADMIN")!;
  const rh = { idUtilisateur: rhU.id, idCollaborateur: rhU.idCollaborateur, role: "RH_ADMIN" as const };
  const ouvert = (await postesAPourvoir(db))[0];
  const c = await creerContrat(db, rh, ouvert.p.id, null, { prenom: "Awa", nom: "Diallo", emailPerso: "awa@exemple.fr", dateNaissance: null, typeContrat: "CDI", dateDebut: "2027-01-04", dateFin: null, salaireBrut: 2200, tauxTemps: 1 }, "2026-11-20");
  assert.ok(c.ok);
  return { db, rh, id: c.ok ? c.id : 0 };
}

test("lot 72 : clauses supplémentaires numérotées, rétablissement qui conserve les clauses et peut être annulé", async () => {
  const { db, rh, id } = await base();
  const E = await getEntreprise(db);
  let l = await lireContrat(db, rh, id);
  const t0 = articlesContrat(l!.c, l!.p, E);
  const articles = Object.fromEntries(t0.articles.map((a) => [a.titre, a.texte]));
  assert.equal((await redigerContrat(db, rh, id, { preambule: t0.preambule, articles, clauses: "", clausesSup: [{ titre: "Télétravail", texte: "" }] })).ok, false, "clause sans texte refusée");
  const mob = MODELES_CLAUSES.find((m) => m.titre === "Clause de mobilité")!;
  const r = await redigerContrat(db, rh, id, { preambule: t0.preambule, articles: { ...articles, "Article 6 - Lieu de travail": "Lieu : Vélizy." }, clauses: "", clausesSup: [mob, { titre: "Télétravail", texte: "Deux jours par semaine." }] });
  assert.ok(r.ok && r.n === 3, JSON.stringify(r));
  l = await lireContrat(db, rh, id);
  const t1 = articlesContrat(l!.c, l!.p, E);
  assert.equal(t1.articles.length, 9);
  assert.equal(t1.articles[7].titre, "Article 8 - Clause de mobilité"); assert.equal(t1.articles[8].titre, "Article 9 - Télétravail");
  // Rétablir : articles automatiques, clauses conservées
  assert.ok((await retablirTexteContrat(db, rh, id)).ok);
  l = await lireContrat(db, rh, id);
  const t2 = articlesContrat(l!.c, l!.p, E);
  assert.notEqual(t2.articles[5].texte, "Lieu : Vélizy."); assert.equal(t2.articles.length, 9, "clauses conservées");
  assert.ok(l!.c.texteModifie?.precedent, "version rédigée gardée");
  // Annuler le rétablissement : la version rédigée revient
  assert.ok((await annulerRetablissement(db, rh, id)).ok);
  l = await lireContrat(db, rh, id);
  assert.equal(articlesContrat(l!.c, l!.p, E).articles[5].texte, "Lieu : Vélizy.");
  assert.equal((await annulerRetablissement(db, rh, id)).ok, false, "rien à annuler");
});

test("lot 72 : le numéro de sécurité sociale ne bloque pas la transmission (signalé à la RH)", async () => {
  const { db, rh, id } = await base();
  const lien = await genererLienInfos(db, rh, id, false, "", new Date(), "https://x");
  const jeton = lien.ok ? lien.lien.split("/").pop()! : "";
  const infos = { nationalite: "Française", dateNaissance: "1996-03-14", lieuNaissance: "Paris", nir: "", telephone: "0612345678", adresse: "3 rue des Lilas", codePostal: "78140", ville: "Vélizy", urgenceNom: "Ali Diallo", urgenceLien: "Frère / sœur", urgenceTelephone: "0611111111", urgenceEmail: "", situationFamiliale: "Célibataire" };
  let s = await soumettreInfos(db, jeton, infos, [], "2026-11-20");
  assert.ok(s.ok, s.ok ? "" : s.erreur);
  let l = await lireContrat(db, rh, id);
  assert.equal(l!.c.infosSalarie!.nirAVerifier, "1");
  s = await soumettreInfos(db, jeton, { ...infos, nir: "1234" }, [], "2026-11-20");
  assert.ok(s.ok, "numéro incohérent accepté");
  const corps = "2960399352123", nir = corps + String(97 - Number(BigInt(corps) % 97n)).padStart(2, "0");
  assert.ok((await soumettreInfos(db, jeton, { ...infos, nir }, [], "2026-11-20")).ok);
  l = await lireContrat(db, rh, id); assert.equal(l!.c.infosSalarie!.nirAVerifier, "");
  assert.ok((await soumettreInfos(db, jeton, { ...infos, nir: "" }, [], "2026-11-20")).ok);
  l = await lireContrat(db, rh, id); assert.equal(l!.c.infosSalarie!.nir, nir, "laissé vide : numéro déjà transmis conservé");
});

test("lot 72 : création de compte pour un collaborateur sans compte", async () => {
  const { db, rh } = await base();
  const [c] = await db.select().from(schema.collaborateurs).limit(1);
  await db.delete(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, c.idCollaborateur));
  assert.ok((await collaborateursSansCompte(db)).some((x) => x.id === c.idCollaborateur));
  assert.equal((await creerCompteCollaborateur(db, { idUtilisateur: rh.idUtilisateur, role: "MANAGER" }, c.idCollaborateur)).ok, false, "réservé à la RH");
  const r = await creerCompteCollaborateur(db, rh, c.idCollaborateur);
  assert.ok(r.ok && r.motDePasse.length >= 10);
  assert.ok(!(await collaborateursSansCompte(db)).some((x) => x.id === c.idCollaborateur));
});

test("lot 72 : règlement intérieur signé, les deux encarts de signature ne se chevauchent plus", async () => {
  const M = 60, L = 595.28 - 2 * M, e = encartsSignature(M, L);
  assert.ok(e.gauche.x + e.gauche.w + 10 <= e.droite.x, "écart d'au moins 10 points entre les encarts");
  assert.ok(e.droite.x + e.droite.w <= M + L + 0.01, "l'encart de droite reste dans la page");
  const pdf = await genererReglementPdf({ nom: "Nereis", adresse: "Paris" } as never, { nom: "Claire Morel", fonction: "Présidente-directrice générale" }, "RH", new Date(), { nom: "Maxime DURAND", fonction: "DRH", le: new Date() });
  assert.equal(Buffer.from(pdf).subarray(0, 4).toString(), "%PDF");
});

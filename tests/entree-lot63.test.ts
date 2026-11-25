import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { articlesContrat, nirValide, periodeEssai } from "../src/lib/entree";
import { apercuContratPdf, assurerPostesDepuisCollaborateurs, classifications, commenterContrat, contratParJetonInfos, creerContrat, creerProfil, deciderContrat, detailPoste, envoyerEnValidation,
  genererLienInfos, inviterRedacteurs, lireContrat, modifierContrat, postesAPourvoir, signerContrat, soumettreInfos } from "../src/lib/entree-db";
import type { Db } from "../src/db/connect";

test("période d'essai, NIR, texte du contrat", () => {
  assert.equal(periodeEssai("CDI", "Cadre", "2027-01-04", null), "4 mois"); assert.equal(periodeEssai("CDI", "Employé", "2027-01-04", null), "2 mois");
  assert.equal(periodeEssai("CDD", "Employé", "2027-01-04", "2027-03-31"), "13 jours"); assert.equal(periodeEssai("CDD", "Employé", "2027-01-04", "2027-12-31"), "1 mois");
  assert.equal(periodeEssai("Stage", "Employé", "2027-01-04", "2027-03-31"), "Aucune (convention de stage)");
  assert.ok(nirValide("185057800608491")); assert.ok(!nirValide("185057800608492"));
  const t = articlesContrat({ prenom: "A", nom: "B", typeContrat: "CDI", dateDebut: "2027-01-04", dateFin: null, dateNaissance: "1990-01-01", salaireBrut: "2200", tauxTemps: "1", periodeEssai: "2 mois", infosSalarie: null }, { code: "X-1", intitule: "Vendeur", codeService: "VENTES", etablissement: "Magasin", niveauClassification: "Employé N2", csp: "Employé" }, { nom: "Octo", adresse: "Paris" });
  assert.match(t.articles.map((a) => a.texte).join(" "), /26[\s\u202f]400,00 euros/); assert.match(t.articles[2].texte, /2 mois/);
});

test("création du contrat, co-rédaction, lien du futur salarié, commentaires, rejet, circuit", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerPostesDepuisCollaborateurs(db);
  const us = await db.select().from(schema.utilisateurs);
  const act = (u: typeof us[number]) => ({ idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: u.role as "RH_ADMIN" });
  const rhs = us.filter((u) => u.role === "RH_ADMIN"), rh = act(rhs[0]), rh2 = rhs[1] ? act(rhs[1]) : null;
  assert.ok((await classifications(db)).includes("Employé N2"));
  const ouvert = (await postesAPourvoir(db))[0]; assert.ok(ouvert);
  const mgrU = us.find((u) => u.idCollaborateur === ouvert.p.idManagerPoste);
  const S = { prenom: "Awa", nom: "Diallo", emailPerso: "awa.diallo@exemple.fr", dateNaissance: null, typeContrat: "CDI", dateDebut: "2027-01-04", dateFin: null, salaireBrut: 2200, tauxTemps: 1 };
  const c = await creerContrat(db, rh, ouvert.p.id, null, S, "2026-11-20"); assert.ok(c.ok); const id = c.ok ? c.id : 0;
  let l = await lireContrat(db, rh, id);
  assert.equal(l!.c.statut, "creation"); assert.ok(l!.c.periodeEssai);
  assert.equal((await envoyerEnValidation(db, rh, id)).ok, false, "date de naissance manquante");
  if (mgrU) { assert.ok((await inviterRedacteurs(db, rh, id, [mgrU.id])).ok); assert.ok(await lireContrat(db, act(mgrU), id), "rédacteur invité"); }
  if (rh2) assert.ok((await inviterRedacteurs(db, rh, id, [rh2.idUtilisateur])).ok);
  const lien = await genererLienInfos(db, rh, id, true, "Bienvenue !", new Date("2026-11-20T10:00:00Z")); assert.ok(lien.ok);
  const jeton = lien.ok ? lien.lien.split("/").pop()! : "";
  assert.ok(await contratParJetonInfos(db, jeton, new Date("2026-11-21T10:00:00Z")));
  const infos = { nationalite: "Sénégalaise", dateNaissance: "1996-03-14", lieuNaissance: "Dakar, Sénégal", nir: "296039935212345", telephone: "06 12 34 56 78", adresse: "3 rue des Lilas", codePostal: "78140", ville: "Vélizy", urgenceNom: "Mamadou Diallo", urgenceLien: "Parent", urgenceTelephone: "0611223344", urgenceEmail: "m.diallo@exemple.fr", situationFamiliale: "Célibataire" };
  // Lot 72 : un NIR incohérent ne bloque plus (signalé à la RH) ; le contrôle suivant porte sur le titre de séjour
  const nir = (() => { const corps = "2960399352123"; const cle = 97 - Number(BigInt(corps) % 97n); return corps + String(cle).padStart(2, "0"); })();
  assert.equal((await soumettreInfos(db, jeton, { ...infos, nir }, [], "2026-11-20")).ok, false, "titre de séjour obligatoire hors nationalité française");
  assert.ok((await soumettreInfos(db, jeton, { ...infos, nir }, [{ nature: "titre_sejour", nom: "ts.pdf", contenu: Buffer.from("%PDF-1.4\n") }], "2026-11-20")).ok);
  l = await lireContrat(db, rh, id);
  assert.equal(l!.c.dateNaissance, "1996-03-14"); assert.equal(l!.pieces.length, 1); assert.ok(l!.c.courriels.length >= 2, "courriels simulés tracés");
  assert.ok((await commenterContrat(db, rh, id, "période d'essai", "Vérifier le renouvellement")).ok);
  assert.ok((await modifierContrat(db, rh, id, { ...S, dateNaissance: "1996-03-14", salaireBrut: 2300 }, "2026-11-20")).ok);
  assert.ok((await envoyerEnValidation(db, rh, id)).ok);
  assert.equal((await modifierContrat(db, rh, id, { ...S, dateNaissance: "1996-03-14" }, "2026-11-20")).ok, false, "lecture seule en validation");
  assert.equal(await contratParJetonInfos(db, jeton), null, "lien fermé après envoi en validation");
  assert.ok((await deciderContrat(db, rh, id, "refuser", "Salaire à revoir")).ok);
  l = await lireContrat(db, rh, id); assert.equal(l!.c.statut, "creation", "rejet : retour en création");
  assert.ok((await envoyerEnValidation(db, rh, id)).ok);
  assert.ok((await deciderContrat(db, rh, id, "valider", "")).ok);
  if (ouvert.p.idManagerPoste && mgrU) assert.ok((await deciderContrat(db, act(mgrU), id, "valider", "")).ok); else assert.ok((await deciderContrat(db, rh, id, "valider", "")).ok);
  const s = await deciderContrat(db, rh, id, "valider", "", new Date("2026-11-20T10:00:00Z")); assert.ok(s.ok && s.lien);
  assert.ok((await signerContrat(db, s.ok ? s.lien!.split("/").pop()! : "", "Awa Diallo", true, new Date("2026-11-21T10:00:00Z"))).ok);
  const pdf = await apercuContratPdf(db, rh, id); assert.ok(pdf && pdf.contenu.subarray(0, 4).toString() === "%PDF");
  const pr = await creerProfil(db, rh, id); assert.ok(pr.ok);
  const [ip] = await db.select().from(schema.infosPersonnelles).where(eq(schema.infosPersonnelles.idCollaborateur, pr.ok ? pr.idCollaborateur : 0));
  assert.equal(ip.ville, "Vélizy");
  const docs = await db.select().from(schema.documents).where(eq(schema.documents.idCollaborateur, pr.ok ? pr.idCollaborateur : 0));
  assert.ok(docs.some((d) => d.categorie === "Pièce d'identité"));
  const d = await detailPoste(db, ouvert.p.id); assert.equal(d!.salaries.length, 1); assert.ok(d!.fiche.length > 50);
  // Lot 72 : le compte de connexion est créé avec le profil et figure dans le module Comptes
  assert.ok(pr.ok && pr.compte && /@/.test(pr.compte.email) && pr.compte.motDePasse.length >= 10);
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, pr.ok ? pr.idCollaborateur : 0));
  assert.ok(u && u.mdpAChanger && u.role === "COLLABORATEUR", "compte créé, mot de passe provisoire à changer");
  const { listerComptes, collaborateursSansCompte, creerCompteCollaborateur } = await import("../src/lib/compte-db");
  assert.ok((await listerComptes(db, { q: "Diallo" })).some((x) => x.id === u.id), "visible dans Comptes");
  assert.ok(!(await collaborateursSansCompte(db)).some((x) => x.id === (pr.ok ? pr.idCollaborateur : 0)));
  assert.equal((await creerCompteCollaborateur(db, rh, pr.ok ? pr.idCollaborateur : 0)).ok, false, "pas de second compte");
});

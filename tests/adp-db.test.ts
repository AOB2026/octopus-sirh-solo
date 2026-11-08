import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { alertesPour, marquerAlerte, deposerDocument, listerDocuments, lireDocument, supprimerDocument, genererDocument, typeReel } from "../src/lib/adp-db";
import { setEntreprise, getEntreprise } from "../src/lib/parametres";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const { utilisateurs, collaborateurs } = schema;
const REF = "2025-11-10"; // les dates du CSV de test sont de 2023-2026 : cette date produit des alertes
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
const PDF = Buffer.from("%PDF-1.4\n%fake\n");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("xx")]);

test("types de fichiers reconnus par leur contenu", () => {
  assert.equal(typeReel(PDF)?.ext, "pdf");
  assert.equal(typeReel(PNG)?.ext, "png");
  assert.equal(typeReel(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.ext, "jpg");
  assert.equal(typeReel(Buffer.from([0x50, 0x4b, 3, 4, 0]))?.ext, "docx");
  assert.equal(typeReel(Buffer.from("<script>alert(1)</script>")), null);
  assert.equal(typeReel(Buffer.from("MZ\x90\x00")), null);
});

test("alertes : périmètre selon le rôle, suivi traitée / ignorée", async () => {
  const db = await base();
  const rh = await acteur(db, 1012), mgr = await acteur(db, 1002), col = await acteur(db, 1001);
  const toutes = await alertesPour(db, rh, REF);
  assert.ok(toutes.length > 0, "le jeu de données produit des alertes");
  assert.deepEqual(await alertesPour(db, col, REF), [], "un collaborateur n'a pas d'alertes de gestion");
  const equipe = new Set([1002, 1004, 1008, 1009, 1010, 1011]);
  const aMgr = await alertesPour(db, mgr, REF);
  assert.ok(aMgr.every((x) => equipe.has(x.idCollaborateur)), "le manager ne voit que son équipe");
  assert.ok(aMgr.length <= toutes.length);

  const cible = toutes[0];
  assert.equal((await marquerAlerte(db, rh, cible.cle, "traitee", REF)).ok, true);
  assert.ok(!(await alertesPour(db, rh, REF)).some((x) => x.cle === cible.cle), "masquée une fois traitée");
  const avec = await alertesPour(db, rh, REF, { avecTraitees: true });
  assert.equal(avec.find((x) => x.cle === cible.cle)?.suivi, "traitee");
  assert.equal((await marquerAlerte(db, rh, cible.cle, "ignoree", REF)).ok, true, "changement de statut possible");
  assert.equal((await marquerAlerte(db, rh, cible.cle, "rouverte", REF)).ok, true);
  assert.ok((await alertesPour(db, rh, REF)).some((x) => x.cle === cible.cle), "réapparaît une fois rouverte");
  // hors périmètre / inconnue / collaborateur
  assert.equal((await marquerAlerte(db, col, cible.cle, "traitee", REF)).ok, false);
  assert.equal((await marquerAlerte(db, rh, "fin_contrat:999999:2030-01-01", "traitee", REF)).ok, false);
  const horsEquipe = toutes.find((x) => !equipe.has(x.idCollaborateur));
  if (horsEquipe) assert.equal((await marquerAlerte(db, mgr, horsEquipe.cle, "traitee", REF)).ok, false, "alerte d'un autre service refusée");
});

test("documents : dépôt RH, droits de lecture, validation du contenu", async () => {
  const db = await base();
  const rh = await acteur(db, 1012), mgr = await acteur(db, 1002), col = await acteur(db, 1004), autre = await acteur(db, 1001);
  const ok = await deposerDocument(db, rh, { idCollaborateur: 1004, categorie: "Contrat", nomFichier: "contrat.pdf", contenu: PDF });
  assert.equal(ok.ok, true);
  const id = (ok as { id: number }).id;
  // un non-RH ne dépose pas
  assert.equal((await deposerDocument(db, col, { idCollaborateur: 1004, categorie: "Autre", nomFichier: "x.pdf", contenu: PDF })).ok, false);
  // mauvais contenu, extension mensongère, trop gros, vide, catégorie, inconnu
  const faux = await deposerDocument(db, rh, { idCollaborateur: 1004, categorie: "Autre", nomFichier: "photo.pdf", contenu: Buffer.from("<html>") });
  assert.equal(faux.ok, false);
  const gros = await deposerDocument(db, rh, { idCollaborateur: 1004, categorie: "Autre", nomFichier: "g.pdf", contenu: Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]) });
  assert.equal(gros.ok, false);
  assert.equal((await deposerDocument(db, rh, { idCollaborateur: 1004, categorie: "Autre", nomFichier: "v.pdf", contenu: Buffer.alloc(0) })).ok, false);
  assert.equal((await deposerDocument(db, rh, { idCollaborateur: 1004, categorie: "Bidon", nomFichier: "a.pdf", contenu: PDF })).ok, false);
  assert.equal((await deposerDocument(db, rh, { idCollaborateur: 424242, categorie: "Autre", nomFichier: "a.pdf", contenu: PDF })).ok, false);
  // le nom suit le vrai format et est nettoyé
  const r2 = await deposerDocument(db, rh, { idCollaborateur: 1004, categorie: "Autre", nomFichier: '../../etc/passwd".exe', contenu: PNG });
  assert.equal(r2.ok, true);
  const noms = (await listerDocuments(db, rh, 1004)).map((d) => d.nomFichier);
  assert.ok(noms.every((n) => !/[\\/"]/.test(n)), noms.join("|"));
  assert.ok(noms.some((n) => n.endsWith(".png")));
  // lecture : RH oui, le salarié concerné oui, son manager non, un autre salarié non
  assert.ok(await lireDocument(db, rh, id));
  assert.ok(await lireDocument(db, col, id));
  assert.equal(await lireDocument(db, mgr, id), null);
  assert.equal(await lireDocument(db, autre, id), null);
  assert.deepEqual(await listerDocuments(db, mgr, 1004), []);
  assert.deepEqual(await listerDocuments(db, autre, 1004), []);
  // suppression : RH seulement
  assert.equal((await supprimerDocument(db, col, id)).ok, false);
  assert.equal((await supprimerDocument(db, rh, id)).ok, true);
  assert.equal(await lireDocument(db, rh, id), null);
});

test("documents PDF générés : archivés, vrais PDF, règles par type de contrat", async () => {
  const db = await base();
  const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  const [cdi] = await db.select().from(collaborateurs).where(eq(collaborateurs.typeContrat, "CDI")).limit(1);
  const [cdd] = await db.select().from(collaborateurs).where(eq(collaborateurs.typeContrat, "CDD")).limit(1);
  for (const t of ["attestation_travail", "attestation_salaire", "fin_essai"]) {
    const r = await genererDocument(db, rh, cdi.idCollaborateur, t, REF);
    assert.equal(r.ok, true, t);
    const d = await lireDocument(db, rh, (r as { id: number }).id);
    assert.equal(d!.contenu.subarray(0, 5).toString(), "%PDF-");
    assert.equal(d!.genere, true); assert.equal(d!.typeMime, "application/pdf");
  }
  assert.equal((await genererDocument(db, rh, cdd.idCollaborateur, "fin_essai", REF)).ok, false, "pas de fin d'essai pour un CDD");
  assert.equal((await genererDocument(db, rh, cdi.idCollaborateur, "fin_contrat", REF)).ok, false, "pas de fin de contrat pour un CDI");
  if (cdd.dateFinContrat) assert.equal((await genererDocument(db, rh, cdd.idCollaborateur, "fin_contrat", REF)).ok, true);
  assert.equal((await genererDocument(db, rh, cdi.idCollaborateur, "inconnu", REF)).ok, false);
  assert.equal((await genererDocument(db, rh, cdi.idCollaborateur, "constructor", REF)).ok, false);
  assert.equal((await genererDocument(db, col, 1004, "attestation_travail", REF)).ok, false, "génération réservée aux RH");
});

test("paramètres entreprise : valeurs par défaut puis personnalisées", async () => {
  const db = await base();
  assert.match((await getEntreprise(db)).nom, /Octopus/);
  await setEntreprise(db, { nom: "Maison Test", adresse: "2 rue B", signataire: "Mme X", fonctionSignataire: "DRH" });
  assert.equal((await getEntreprise(db)).nom, "Maison Test");
  await setEntreprise(db, { nom: " ", adresse: "2 rue B", signataire: "Mme X", fonctionSignataire: "DRH" });
  assert.match((await getEntreprise(db)).nom, /Octopus/, "un nom vide revient au défaut");
});

test("PDF : caractères français courants (œ, accents, apostrophes courbes) sans erreur", async () => {
  const { genererPdf } = await import("../src/lib/documents-pdf");
  const e = { nom: "Société d’Œuvres", adresse: "1 rue de l’Église", signataire: "Mme Çelik", fonctionSignataire: "DRH" };
  const d = { prenom: "Zoé", nom: "Bœuf 🐙", typeContrat: "CDI", intitulePoste: "Chargée d’études", niveauClassification: "Cadre", dateEmbauche: "2025-01-02", dateFinContrat: null, salaireBrutMensuel: 3000, tauxTempsTravail: 1, finEssai: "2025-05-02", dateEdition: "2025-11-10" };
  const octets = await genererPdf("attestation_travail", d, e);
  assert.equal(Buffer.from(octets.subarray(0, 5)).toString(), "%PDF-");
});

test("documents : le manager dépose pour son équipe (catégories limitées) et ne voit que ses dépôts ; date du document", async () => {
  const db = await base();
  const rh = await acteur(db, 1012), mgr = await acteur(db, 1002), salarie = await acteur(db, 1004), autreMgr = await acteur(db, 1006);
  const dm = (categorie: string, extra = {}) => ({ idCollaborateur: 1004, categorie, nomFichier: "a.pdf", contenu: PDF, ...extra });
  const ok = await deposerDocument(db, mgr, dm("Attestation", { dateDocument: "2025-09-30" }));
  assert.equal(ok.ok, true);
  const idMgr = (ok as { id: number }).id;
  // catégories sensibles refusées au manager
  for (const c of ["Contrat", "Avenant", "Pièce d'identité", "Justificatif médical"]) assert.equal((await deposerDocument(db, mgr, dm(c))).ok, false, c);
  // pas pour lui-même, ni pour une personne hors de son équipe directe
  assert.equal((await deposerDocument(db, mgr, { ...dm("Autre"), idCollaborateur: 1002 })).ok, false);
  assert.equal((await deposerDocument(db, autreMgr, dm("Autre"))).ok, false);
  // date invalide ou future
  assert.equal((await deposerDocument(db, mgr, dm("Autre", { dateDocument: "31/02/2025" }))).ok, false);
  assert.equal((await deposerDocument(db, mgr, dm("Autre", { dateDocument: "2999-01-01" }))).ok, false);
  // un document RH reste invisible du manager ; le sien est visible, la date est conservée
  const rhDoc = (await deposerDocument(db, rh, dm("Contrat"))) as { id: number };
  const liste = await listerDocuments(db, mgr, 1004);
  assert.deepEqual(liste.map((d) => d.id), [idMgr]);
  assert.equal(String(liste[0].dateDocument), "2025-09-30");
  assert.ok(await lireDocument(db, mgr, idMgr));
  assert.equal(await lireDocument(db, mgr, rhDoc.id), null);
  // le salarié voit tout son dossier ; un autre manager rien
  assert.equal((await listerDocuments(db, salarie, 1004)).length, 2);
  assert.deepEqual(await listerDocuments(db, autreMgr, 1004), []);
  assert.equal(await lireDocument(db, autreMgr, idMgr), null);
  // le manager ne supprime pas
  assert.equal((await supprimerDocument(db, mgr, idMgr)).ok, false);
});

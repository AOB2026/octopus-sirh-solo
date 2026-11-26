import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import { importerCollaborateurs } from "../src/lib/import-db";
import { calculerBulletinReg, CUMULS_VIDES, PARAM_REG_DEFAUT, VARIABLES_REG_VIDES, type EntreeReg } from "../src/lib/paie-reglementaire";
import { expliquerBulletin } from "../src/lib/bulletin-explication";
import { genererBulletinRegPdf } from "../src/lib/bulletin-reg-pdf";
import { ENTREPRISE_PAIE_DEFAUT } from "../src/lib/paie-reg-db";
import { bulletinExplique, bulletinExpliquePour } from "../src/lib/bulletin-explique-db";
import { documentsCoffre, ouvrirCoffreDirect, preparerCoffresDemo } from "../src/lib/coffre-db";

const entree = (o: Partial<EntreeReg["salarie"]> = {}): EntreeReg => ({
  annee: 2026, mois: 3, debut: "2026-03-01", fin: "2026-03-31", recurrents: [], variables: { ...VARIABLES_REG_VIDES, hs25: 4 }, cumuls: CUMULS_VIDES,
  salarie: { id: 1008, categorie: "non_cadre", typeContrat: "CDI", salaireBase: 2600, tauxTemps: 1, dateEmbauche: "2020-01-06", dateFinContrat: null, dateSortie: null, mutuelle: "affilie", prevoyance: true, pas: { mode: "personnalise", taux: 6.2 }, abonnementTransport: 80, tickets: true, soldeCp: 12, soldeRtt: 3, ...o },
});
const donnees = (r: ReturnType<typeof calculerBulletinReg>) => ({
  libellePeriode: "mars 2026", debut: "2026-03-01", fin: "2026-03-31", idCollaborateur: 1008, prenom: "Jean", nom: "Noël", poste: "Employé", classification: "Niveau III", typeContrat: "CDI",
  service: "VENTES", dateEmbauche: "2020-01-06", categorie: "non_cadre" as const, tauxTemps: 1, numeroSecu: "", iban: "", modePaiement: "virement" as const, resultat: r,
  adresse: { ligne: "3 rue des Tests", codePostal: "75010", ville: "Paris" },
});
const ENT = { nom: "Nereis (société fictive)", adresse: "1 rue de l'Exemple, 75000 Paris" } as never;

test("explication : 5 étapes du brut au net, montants cohérents, répartition proche de 100 %", () => {
  const r = calculerBulletinReg(entree(), PARAM_REG_DEFAUT), x = expliquerBulletin(r, { modePaiement: "virement", dateReglement: "31/03/2026" });
  assert.equal(x.etapes.length, 5);
  assert.equal(x.etapes[0].montant, r.totaux.brut); assert.equal(x.etapes[1].montant, -r.totaux.cotisationsSalariales);
  assert.equal(x.etapes[3].montant, -r.totaux.pas); assert.equal(x.etapes[4].montant, r.totaux.netAPayer);
  assert.match(x.etapes[4].texte, /^C'est la somme versée sur votre compte bancaire le 31\/03\/2026/);
  const somme = x.partNet + x.partCotisations + x.partImpot + x.partAutres;
  assert.ok(Math.abs(somme - 100) < 0.5, `répartition ${somme}`);
  assert.ok(x.risques.some((k) => k.risque === "Retraite" && k.salarie > 0 && /retraite/i.test(k.aQuoiCaSert)));
  assert.ok(x.bonASavoir.some((b) => /coffre-fort/.test(b)));
});

test("bulletin clarifié : PDF lisible, page explicative en plus, logo, rien n'est perdu sur les pages", async () => {
  const r = calculerBulletinReg(entree(), PARAM_REG_DEFAUT);
  const sans = await PDFDocument.load(await genererBulletinRegPdf(donnees(r), ENT, ENTREPRISE_PAIE_DEFAUT));
  const avec = await PDFDocument.load(await genererBulletinRegPdf(donnees(r), ENT, ENTREPRISE_PAIE_DEFAUT, { explication: true }));
  assert.equal(avec.getPageCount(), sans.getPageCount() + 1, "une page « Comprendre mon bulletin » en plus");
  assert.ok(sans.getPageCount() <= 2, "bulletin sur une ou deux pages");
  assert.match(avec.getSubject() ?? "", /expliqué/);
  // rectificatif : la mention apparaît et le PDF reste valide
  const rect = await genererBulletinRegPdf({ ...donnees(r), libellePeriode: "mars 2026 - rectificatif n° 1 (annule et remplace)" }, ENT, ENTREPRISE_PAIE_DEFAUT);
  assert.ok((await PDFDocument.load(rect)).getPageCount() >= 1);
});

test("coffre : accès direct depuis le portail, bulletins expliqués déposés sans doublon, profils de démonstration", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, 1008));
  const a = { idUtilisateur: u.id, idCollaborateur: 1008, role: "COLLABORATEUR" as const };
  // un bulletin validé (moteur complet)
  const [p] = await db.insert(schema.paiePeriodes).values({ annee: 2026, mois: 3, statut: "validee", moteur: "complet" } as never).returning();
  const r = calculerBulletinReg(entree(), PARAM_REG_DEFAUT);
  const [b] = await db.insert(schema.paieBulletins).values({ idPeriode: p.id, idCollaborateur: 1008, codeService: "VENTES", classification: "Niveau III", lignes: [], moteur: "complet", detail: r, brutTotal: String(r.totaux.brut), cotisationsSalariales: String(r.totaux.cotisationsSalariales), mutuelle: "0", netAPayer: String(r.totaux.netAPayer), cotisationsPatronales: String(r.totaux.cotisationsPatronales), coutEmployeur: String(r.totaux.coutEmployeur) } as never).returning();

  assert.equal(await bulletinExplique(db, 999999), null);
  const x = await bulletinExplique(db, b.id); assert.ok(x);
  assert.match(x!.titre, /Bulletin expliqué mars 2026/);
  assert.equal(await bulletinExpliquePour(db, { idUtilisateur: 1, idCollaborateur: 1004, role: "COLLABORATEUR" }, b.id), null, "un autre salarié n'y a pas accès");
  assert.ok(await bulletinExpliquePour(db, a, b.id), "le salarié concerné y a accès");

  const o = await ouvrirCoffreDirect(db, a); assert.ok(o.ok && o.cree);
  const [c] = await db.select().from(schema.coffreComptes).where(eq(schema.coffreComptes.idCollaborateur, 1008));
  assert.match(c.email, /@/); assert.equal(c.motDePasseHash, null, "aucun mot de passe créé ni modifié");
  const docs = await documentsCoffre(db, c.id);
  assert.ok(docs.some((d) => d.categorie === "bulletin" && /expliqué/.test(d.titre)), "bulletin expliqué déposé");
  const o2 = await ouvrirCoffreDirect(db, a); assert.ok(o2.ok && !o2.cree && o2.deposes === 0, "second accès : même coffre, pas de doublon");
  assert.equal((await ouvrirCoffreDirect(db, { ...a, idCollaborateur: null })).ok, false);

  const n = await preparerCoffresDemo(db, [u.email]);
  assert.equal(n, 1); assert.equal(await preparerCoffresDemo(db, [u.email]), 0, "une seule fois");
  const j = await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "coffre_acces_direct"));
  assert.ok(j.length >= 2, "accès tracés au journal");
});

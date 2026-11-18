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
import { chercherConnaissance, detecterIntention, normaliser, CONNAISSANCES } from "../src/lib/assistant";
import { repondre, transmettreRh } from "../src/lib/assistant-db";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

test("compréhension des questions personnelles (formulations variées)", () => {
  const cas: [string, string][] = [
    ["Combien de congés payés me reste-t-il ?", "solde_cp"], ["il me reste combien de CP", "solde_cp"], ["Mes vacances, j'en ai encore combien ?", "solde_cp"],
    ["Combien de RTT ai-je ?", "solde_rtt"], ["solde rtt", "solde_rtt"], ["Comment poser un congé ?", "poser_conge"], ["je voudrais demander des RTT", "poser_conge"],
    ["Ma demande de congé est-elle validée ?", "demandes_absence"], ["Quel est mon contrat ?", "contrat"], ["Quand se termine mon CDD ?", "contrat"],
    ["Depuis quand suis-je dans l'entreprise ?", "anciennete"], ["Quelle est mon ancienneté", "anciennete"], ["Quel est mon salaire brut ?", "salaire"],
    ["Quel est mon dernier net à payer ?", "bulletin"], ["où est ma fiche de paie", "bulletin"], ["Qui est mon manager ?", "manager"], ["c'est qui mon responsable", "manager"],
    ["Quels sont mes horaires cette semaine ?", "horaires"], ["Ai-je fait des heures supplémentaires ce mois-ci ?", "heures_sup"], ["Quand finit ma période d'essai ?", "periode_essai"],
    ["Quand est ma prochaine visite médicale ?", "visite_medicale"], ["Suis-je inscrit à une formation ?", "formation"], ["Ai-je une mutuelle ?", "mutuelle"],
    ["Quel est le salaire minimum de ma grille ?", "minimum"], ["Je veux une attestation de salaire", "attestation"], ["Combien de congés j'acquiers par mois ?", "acquisition_cp"],
    ["Quel est le solde de congés de mon collègue Martin ?", "donnees_autrui"], ["Bonjour", "bonjour"], ["Comment contacter les RH ?", "contact_rh"],
  ];
  for (const [q, i] of cas) assert.equal(detecterIntention(q), i, q);
  assert.equal(detecterIntention("Combien de jours pour un mariage ?"), null);
  assert.equal(normaliser("Congés PAYÉS, l'été !"), "conges payes l ete");
});

test("base de connaissances : convention IDCC 2216 et loi, toujours sourcées", () => {
  const top = (q: string) => chercherConnaissance(q)[0]?.id;
  assert.equal(top("Combien de jours pour un mariage ?"), "evenements_familiaux");
  assert.equal(top("La pause est-elle payée ?"), "pause");
  assert.equal(top("Qu'est-ce que la prime annuelle ?"), "prime_annuelle");
  assert.equal(top("mon enfant est malade, ai-je droit à des jours ?"), "enfant_malade");
  assert.equal(top("Combien sont majorées les heures supplémentaires ?"), "heures_sup");
  assert.equal(top("travail le dimanche majoration"), "dimanche");
  assert.equal(top("quel préavis si je démissionne"), "preavis");
  assert.equal(top("arrêt maladie maintien de salaire"), "maladie");
  assert.deepEqual(chercherConnaissance("recette de la tarte aux pommes"), []);
  for (const k of CONNAISSANCES) { assert.ok(k.sources.length > 0 && k.sources.every((s) => s.url.startsWith("https://")), k.id); assert.ok(k.reponse.join("").length > 60, k.id); }
});

test("réponses personnelles en base : uniquement les données du salarié connecté", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerCyclesDefaut(db); await assurerAffectationsInitiales(db);
  const u = async (id: number): Promise<Acteur> => { const [x] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, id)); return { idUtilisateur: x.id, idCollaborateur: id, role: x.role as Acteur["role"] }; };
  const col = await u(1004), rh = await u(1012);
  const [c] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, 1004));
  const ref = "2026-11-18";
  const r1 = await repondre(db, col, "Combien de congés payés me reste-t-il ?", ref);
  assert.equal(r1.intention, "solde_cp");
  assert.ok(r1.texte[0].includes(Number(c.soldeCp).toLocaleString("fr-FR")), r1.texte[0]);
  assert.ok(r1.liens.some((l) => l.href === "/absences"));
  const r2 = await repondre(db, rh, "Combien de congés payés me reste-t-il ?", ref);
  const [moi] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idCollaborateur, 1012));
  assert.ok(r2.texte[0].includes(Number(moi.soldeCp).toLocaleString("fr-FR"))); // même la RH n'obtient que SA situation
  assert.match((await repondre(db, rh, "Quel est le salaire de Martin ?", ref)).texte[0], /confidentielles/);
  assert.match((await repondre(db, col, "Quel est mon contrat ?", ref)).texte[0], new RegExp(c.typeContrat));
  assert.match((await repondre(db, col, "Qui est mon manager ?", ref)).texte[0], /manager est/);
  assert.match((await repondre(db, col, "Quels sont mes horaires cette semaine ?", ref)).texte[0], /semaine du 16\/11\/2026/);
  assert.match((await repondre(db, col, "Quel est mon dernier net à payer ?", ref)).texte[0], /Aucun bulletin/);
  const conv = await repondre(db, col, "La pause est-elle payée dans la convention ?", ref);
  assert.equal(conv.intention, "connaissance"); assert.match(conv.texte[0], /5 %/); assert.ok(conv.avertissement && conv.proposerRh && conv.sources.length);
  const inconnu = await repondre(db, col, "Quelle est la capitale de l'Australie ?", ref);
  assert.equal(inconnu.intention, "inconnu"); assert.ok(inconnu.proposerRh);
  // journal : seule l'intention est conservée, jamais le texte de la question
  const j = await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "assistant_question"));
  assert.ok(j.length >= 8); assert.ok(!JSON.stringify(j).includes("Australie"));
  assert.equal((await transmettreRh(db, col, "court")).ok, false);
  assert.ok((await transmettreRh(db, col, "Puis-je reporter mes congés de l'an dernier ?")).ok);
  const [d] = await db.select().from(schema.demandesAdmin).where(eq(schema.demandesAdmin.idCollaborateur, 1004));
  assert.match(d.commentaire ?? "", /assistant RH/);
});

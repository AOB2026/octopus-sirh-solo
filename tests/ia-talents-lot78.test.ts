import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/connect";
import type { Acteur } from "../src/lib/gta-db";
import { importerCollaborateurs } from "../src/lib/import-db";
import { assurerPostesDepuisCollaborateurs } from "../src/lib/entree-db";
import { creerOffre, changerStatutOffre } from "../src/lib/recrutement-db";
import { chargeUtile, competencesRequises, evaluer, proposerFormations, rechercher, type ProfilInterne } from "../src/lib/ia-talents";
import { diffuserOffre, talentsPourOffre } from "../src/lib/ia-talents-db";

const p = (o: Partial<ProfilInterne>): ProfilInterne => ({ id: 1, nom: "N", prenom: "P", service: "RH", poste: "Gestionnaire paie", classification: "TAM N3", typeContrat: "CDI", competences: [], noteEntretien: null, anneeEntretien: null, potentiel: null, souhaits: "", ...o });

test("IA Talents : compétences de l'offre et de la fiche, score explicable, critères, formations, charge utile des sites", () => {
  const req = competencesRequises("Paie|Excel", "- Maîtrise de la DSN et des cotisations.\n- Rigueur, sens de l'organisation\nMission principale :");
  assert.deepEqual(req.slice(0, 2), ["Paie", "Excel"]); assert.ok(req.includes("Maîtrise de la DSN") && req.includes("Rigueur"));
  const b = { intitule: "Gestionnaire paie confirmé", service: "RH", competences: ["Paie", "Excel", "DSN", "SIRH"] };
  const fort = evaluer(b, p({ competences: ["Gestion de la paie", "Excel", "DSN"], noteEntretien: 4, anneeEntretien: 2026, potentiel: 3, souhaits: "Évoluer vers la paie confirmée" }));
  assert.equal(fort.detail.competences, 38); assert.equal(fort.detail.entretien, 20); assert.equal(fort.detail.potentiel, 10); assert.equal(fort.detail.souhaits, 10);
  assert.ok(fort.score >= 85 && fort.raisons.some((r) => /4\/4, dépasse les attentes/.test(r)) && fort.manquantes[0] === "SIRH");
  const faible = evaluer(b, p({ id: 2, service: "LOG", poste: "Cariste", competences: ["CACES"], noteEntretien: 2 }));
  assert.ok(faible.score < 20 && !faible.entretienPositif);
  const r = rechercher(b, [p({ id: 2, service: "LOG", competences: ["Excel"], noteEntretien: 2 }), p({ id: 3, competences: ["Paie", "Excel"], noteEntretien: 3 })], { entretienPositif: true });
  assert.deepEqual(r.map((x) => x.profil.id), [3]);
  const f = proposerFormations([faible], [{ id: 9, intitule: "Les fondamentaux de la DSN", objectifs: "Déclaration sociale nominative", domaine: "Paie", dureeHeures: 14, coutUnitaire: 900, organisme: "Org" }, { id: 8, intitule: "Cariste", objectifs: null, domaine: "Logistique", dureeHeures: 7, coutUnitaire: 300, organisme: "Org" }]);
  assert.ok(f.find((x) => x.competence === "DSN")!.formations.some((x) => x.id === 9));
  const i = chargeUtile("indeed", { id: 5, intitule: "Gestionnaire paie", description: "d", lieu: "Paris", typeContrat: "CDD", salaireAnnuel: 30000, entreprise: "Nereis", competences: ["Paie"] }) as { jobtype: string; referencenumber: string; salary: { min: number } };
  assert.equal(i.jobtype, "contract"); assert.equal(i.referencenumber, "NEREIS-5"); assert.equal(i.salary.min, 28500);
  assert.equal((chargeUtile("linkedin", { id: 5, intitule: "x", description: "d", lieu: "Paris", typeContrat: "CDI", salaireAnnuel: null, entreprise: "N", competences: [] }) as { employmentStatus: string }).employmentStatus, "FULL_TIME");
});

test("IA Talents en base : offre reliée à sa position, recherche, droits, diffusion simulée après publication", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  await assurerPostesDepuisCollaborateurs(db);
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.idCollaborateur, 1012));
  const rh: Acteur = { idUtilisateur: u.id, idCollaborateur: 1012, role: "RH_ADMIN" }, col: Acteur = { idUtilisateur: u.id + 1, idCollaborateur: 1004, role: "COLLABORATEUR" };
  const o = await creerOffre(db, rh, { intitule: "Chargé de recrutement", codeService: "RH", idManager: 1002, typeContrat: "CDI", nbPostes: 1, description: "Recruter les talents de Nereis.", competences: "Recrutement|Communication|GPEC" });
  assert.ok(o.ok); const id = o.ok ? o.id : 0;
  assert.equal(await talentsPourOffre(db, col, id), null, "réservé à la RH");
  const t = await talentsPourOffre(db, rh, id);
  assert.ok(t && t.position, "offre reliée à une position");
  assert.ok(t!.resultats.length > 50 && t!.resultats[0].score >= t!.resultats[1].score);
  assert.ok(t!.resultats[0].communes.length >= 2, "le meilleur profil détient les compétences");
  const filtre = await talentsPourOffre(db, rh, id, { service: "RH", scoreMin: 30 });
  assert.ok(filtre!.resultats.every((x) => x.profil.service === "RH" && x.score >= 30));
  assert.equal((await diffuserOffre(db, rh, id, "indeed")).ok, false, "publier d'abord dans le SIRH");
  assert.ok((await changerStatutOffre(db, rh, id, "Publiée", "2026-11-26")).ok);
  assert.equal((await diffuserOffre(db, rh, id, "monster")).ok, false);
  const d = await diffuserOffre(db, rh, id, "linkedin"); assert.ok(d.ok && /^LINKEDIN-SIMU-/.test(d.reference));
  assert.equal((await talentsPourOffre(db, rh, id))!.diffusions[0].site, "linkedin");
  assert.ok((await db.select().from(schema.journalAudit).where(eq(schema.journalAudit.action, "ia_talents_recherche"))).length >= 3);
});

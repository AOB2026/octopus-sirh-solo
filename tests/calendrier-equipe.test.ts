import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { categoriesDemandees, genererIcs, parJour, trier, type Evenement } from "../src/lib/calendrier-equipe";
import { evenementsEquipe } from "../src/lib/calendrier-equipe-db";
import { chargerDemoAbsences } from "../src/lib/demo/absences";
import { chargerDemoFormation } from "../src/lib/demo/formation";
import { chargerDemoPerformance } from "../src/lib/demo/performance";
import { chargerDemoRecrutement } from "../src/lib/demo/recrutement";
import type { Db } from "../src/db/connect";
import type { Session } from "../src/lib/session";

const REF = "2026-11-08";
const ev = (o: Partial<Evenement>): Evenement => ({ categorie: "absence", classe: "cp", dateDebut: "2026-11-02", dateFin: "2026-11-04", texte: "A", detail: "Alice : CP", attente: false, ...o });

test("catégories : filtre l'URL, ignore les valeurs inconnues", () => {
  assert.equal(categoriesDemandees(undefined).length, 6);
  assert.deepEqual(categoriesDemandees("formation,absence"), ["formation", "absence"]);
  assert.equal(categoriesDemandees("nimporte,quoi").length, 6);
});

test("répartition par jour, recadrée sur la fenêtre", () => {
  const m = parJour([ev({ dateDebut: "2026-10-30", dateFin: "2026-11-03" })], "2026-11-01", "2026-11-30");
  assert.deepEqual([...m.keys()], ["2026-11-01", "2026-11-02", "2026-11-03"]);
});

test("iCalendar : événements à la journée et à l'heure, échappement", () => {
  const ics = genererIcs(trier([ev({ detail: "Bob; chef, \"x\"" }), ev({ categorie: "recrutement", dateDebut: "2026-11-05", dateFin: "2026-11-05", heure: "14:30", detail: "Entretien", attente: false })]));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261102") && ics.includes("DTEND;VALUE=DATE:20261105"));
  assert.ok(ics.includes("DTSTART:20261105T143000"));
  assert.ok(ics.includes("SUMMARY:Bob\; chef\\, \"x\""));
});

async function base() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "Initial!2026" });
  await chargerDemoAbsences(db, REF); await chargerDemoFormation(db, REF); await chargerDemoRecrutement(db, REF); await chargerDemoPerformance(db, REF);
  return db;
}
async function session(db: Db, role: string): Promise<Session> {
  const [u] = await db.select().from(schema.utilisateurs).where(eq(schema.utilisateurs.role, role));
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role } as unknown as Session;
}

test("RH : toutes les catégories, manager et collaborateur restreints à leur portée", async () => {
  const db = await base();
  const fen = ["2026-01-01", "2027-12-31"] as const;
  const rh = await evenementsEquipe(db, await session(db, "RH_ADMIN"), ...fen);
  const cats = new Set(rh.evenements.map((e) => e.categorie));
  assert.ok(cats.has("absence") && cats.has("formation") && cats.has("recrutement"), [...cats].join());
  const mg = await evenementsEquipe(db, await session(db, "MANAGER"), ...fen);
  assert.ok(mg.personnes < rh.personnes && mg.evenements.length < rh.evenements.length);
  const co = await session(db, "COLLABORATEUR");
  const moi = await evenementsEquipe(db, co, ...fen);
  assert.equal(moi.personnes, 1);
  assert.ok(moi.evenements.every((e) => e.categorie !== "recrutement"));
  const filtre = await evenementsEquipe(db, await session(db, "RH_ADMIN"), ...fen, { categories: ["formation"] });
  assert.ok(filtre.evenements.length > 0 && filtre.evenements.every((e) => e.categorie === "formation"));
});

test("maladie : masquée au manager pour son équipe", async () => {
  const db = await base();
  const mg = await session(db, "MANAGER");
  const [m] = await db.select().from(schema.collaborateurs).where(eq(schema.collaborateurs.idManager, mg.idCollaborateur!));
  await db.insert(schema.demandesAbsence).values({ idCollaborateur: m.idCollaborateur, type: "Maladie", dateDebut: "2030-03-04", dateFin: "2030-03-05", jours: "2.0", statut: "validee" });
  const l = (await evenementsEquipe(db, mg, "2030-03-01", "2030-03-31")).evenements;
  assert.equal(l.length, 1);
  assert.ok(!/Maladie/.test(l[0].detail + l[0].texte) && l[0].detail.includes("Absence"));
  const rh = (await evenementsEquipe(db, await session(db, "RH_ADMIN"), "2030-03-01", "2030-03-31")).evenements;
  assert.ok(/Maladie/.test(rh[0].detail));
});

import { anniversaire, estJalon, evenementsRH } from "../src/lib/evenements-rh";
test("événements RH : jalons, 29 février, fin d'essai, fin de contrat", () => {
  assert.deepEqual([1, 2, 4, 5, 7, 10, 15].map(estJalon), [true, false, false, true, false, true, true]);
  assert.equal(anniversaire("2020-02-29", 2023), "2023-02-28");
  assert.equal(anniversaire("2020-02-29", 2024), "2024-02-29");
  const f = { id: 1, prenom: "Léa", nom: "Martin", typeContrat: "CDD", niveauClassification: "AM-5", dateEmbauche: "2021-11-15", dateFinContrat: "2026-12-31" };
  const e = evenementsRH(f, "2026-11-01", "2026-12-31");
  assert.ok(e.some((x) => x.dateDebut === "2026-11-15" && /5 ans/.test(x.detail)));
  assert.ok(e.some((x) => x.dateDebut === "2026-12-31" && /fin de contrat/.test(x.detail)));
  assert.equal(evenementsRH(f, "2026-01-01", "2026-03-31").length, 0);
  assert.equal(evenementsRH({ ...f, dateEmbauche: "2025-11-15", dateFinContrat: null }, "2026-11-01", "2026-11-30").some((x) => /1 an /.test(x.detail)), true);
});
test("RH : événements RH présents dans le calendrier unifié", async () => {
  const db = await base();
  const l = (await evenementsEquipe(db, await session(db, "RH_ADMIN"), "2026-01-01", "2027-12-31", { categories: ["evenement_rh"] })).evenements;
  assert.ok(l.length > 5 && l.every((x) => x.categorie === "evenement_rh"));
  const moi = (await evenementsEquipe(db, await session(db, "COLLABORATEUR"), "2000-01-01", "2030-12-31", { categories: ["evenement_rh"] })).evenements;
  assert.ok(moi.every((x) => x.detail.length > 0) && moi.length < l.length + 50);
});

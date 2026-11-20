import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { tableauDirection } from "../src/lib/pilotage-db";
import { statsEffectifs } from "../src/lib/effectifs-db";
import { pptxDirection, pptxEffectifs } from "../src/lib/pptx-rh";
import type { Db } from "../src/db/connect";

test("exports PowerPoint du tableau de bord direction et des effectifs", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const rh = { idUtilisateur: 1, idCollaborateur: null, role: "RH_ADMIN" as const };
  const d = (await tableauDirection(db, rh, "2026-11-20"))!;
  const a = await pptxDirection(d, "toute l'entreprise");
  const e = await pptxEffectifs((await statsEffectifs(db, rh, "2026-11-20"))!, "2026-11-20");
  assert.equal(a.subarray(0, 2).toString(), "PK"); assert.equal(e.subarray(0, 2).toString(), "PK");
  const xml = a.toString("latin1");
  assert.ok(/ppt\/charts\/chart\d+\.xml/.test(xml), "graphiques natifs");
  if (process.env.SORTIE_PPTX) { writeFileSync(`${process.env.SORTIE_PPTX}/direction.pptx`, a); writeFileSync(`${process.env.SORTIE_PPTX}/effectifs.pptx`, e); }
  assert.equal(await tableauDirection(db, { idUtilisateur: 2, idCollaborateur: 1002, role: "MANAGER" as never }, "2026-11-20"), null);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { importerCollaborateurs } from "../src/lib/import-db";
import { ouvrirPeriodeComplete, validerPeriodeReg, enregistrerDossier, enregistrerVariablesReg, type VariablesSaisie } from "../src/lib/paie-reg-db";
import { chargerEtats, produireEtat } from "../src/lib/paie-etats-db";
import { provisionCp, ecrituresComptables, fichierSepa, recapCotisations, apercuDsn, lignesLivrePaie, texteSepa } from "../src/lib/paie-etats";
import { DOSSIER_PAR_DEFAUT } from "../src/lib/paie-admin";
import { VARIABLES_REG_VIDES } from "../src/lib/paie-reglementaire";
import type { Acteur } from "../src/lib/gta-db";
import type { Db } from "../src/db/connect";

const { utilisateurs } = schema;
async function acteur(db: Db, id: number): Promise<Acteur> {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.idCollaborateur, id));
  return { idUtilisateur: u.id, idCollaborateur: id, role: u.role as Acteur["role"] };
}
const vide = (): VariablesSaisie => ({ ...VARIABLES_REG_VIDES, maladie: { ...VARIABLES_REG_VIDES.maladie }, lignes: [], verifie: false, commentaire: "" });

test("états de fin de mois : livre, cotisations par organisme, écritures équilibrées, SEPA, DSN", async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  await importerCollaborateurs(db, new Uint8Array(readFileSync("data/collaborateurs.csv")), "c.csv", { motDePasseInitial: "x" });
  const rh = await acteur(db, 1012), col = await acteur(db, 1004);
  await enregistrerDossier(db, rh, 1004, { ...DOSSIER_PAR_DEFAUT, iban: "FR7630006000011234567890189", numeroSecu: "185057512345673", bic: "AGRIFRPP" });
  const v = vide(); v.hs25 = 6; v.lignes = [{ nature: "gain_non_soumis", libelle: "Remboursement de frais", montant: 45 }, { nature: "retenue_nette", libelle: "Acompte", montant: 150 }, { nature: "avantage_nature", libelle: "Véhicule", montant: 120 }];
  const id = (await ouvrirPeriodeComplete(db, rh, 2026, 3) as unknown as { id: number }).id;
  assert.equal((await enregistrerVariablesReg(db, rh, id, 1004, v)).ok, true);
  assert.equal(await chargerEtats(db, rh, id), null); // période non validée
  assert.equal((await validerPeriodeReg(db, rh, id)).ok, true);
  assert.equal(await chargerEtats(db, col, id), null); // droits
  const notifs = await db.select().from(schema.notifications).where(eq(schema.notifications.idUtilisateur, col.idUtilisateur));
  assert.ok(notifs.some((n) => /bulletin de paie de/.test(n.titre)), "le salarié est prévenu");
  const d = (await chargerEtats(db, rh, id))!;
  assert.ok(d.bulletins.length > 50);
  // livre de paie : total des lignes = somme des bulletins
  const livre = lignesLivrePaie(d.bulletins);
  assert.equal(Math.round(livre.reduce((s, l) => s + l.netAPayer, 0) * 100), Math.round(d.bulletins.reduce((s, b) => s + b.resultat.totaux.netAPayer, 0) * 100));
  // cotisations : salariales et patronales = totaux des bulletins
  const rec = recapCotisations(d.bulletins);
  const ts = d.bulletins.reduce((s, b) => s + b.resultat.totaux.cotisationsSalariales, 0), tp = d.bulletins.reduce((s, b) => s + b.resultat.totaux.cotisationsPatronales, 0);
  assert.ok(Math.abs(rec.totalSal - ts) < 0.05, `sal ${rec.totalSal} vs ${ts}`);
  assert.ok(Math.abs(rec.totalPat - tp) < 0.05, `pat ${rec.totalPat} vs ${tp}`);
  assert.ok(rec.parOrganisme.some((o) => o.organisme === "URSSAF") && rec.parOrganisme.some((o) => /Agirc/.test(o.organisme)));
  // écritures équilibrées
  const ec = ecrituresComptables(d.bulletins, d.dateFin, d.libelle);
  assert.equal(ec.equilibre, true); assert.ok(ec.ecritures.some((e) => e.compte === "641100" && e.debit > 100000));
  assert.ok(ec.ecritures.some((e) => e.compte === "421000"));
  // SEPA : dossiers sans IBAN exclus, XML cohérent
  const s = fichierSepa(d.bulletins, d.emp, 2026, 3, d.libelle, new Date("2026-03-31T10:00:00Z"));
  assert.deepEqual(s.erreurs, []); assert.equal(s.nbVirements, 1); assert.ok(s.exclus.length > 50 && s.exclus.every((x) => /IBAN manquant|nul/.test(x.raison)));
  assert.match(s.xml, /<NbOfTxs>1<\/NbOfTxs>/); assert.match(s.xml, /FR7630006000011234567890189/); assert.match(s.xml, /<ReqdExctnDt>2026-03-31<\/ReqdExctnDt>/);
  assert.match(s.xml, new RegExp(`<CtrlSum>${s.total.toFixed(2)}</CtrlSum>`));
  assert.equal(fichierSepa(d.bulletins, { ...d.emp, ibanEntreprise: "" }, 2026, 3, d.libelle, new Date()).erreurs.length, 1);
  assert.equal(texteSepa("Éloïse O'Brien & Co <x>"), "Eloise O'Brien Co x");
  const pv = provisionCp(d.bulletins);
  assert.ok(pv.lignes.length > 10 && pv.total > 0 && pv.lignes.every((l) => Math.abs(l.total - (l.indemnite + l.charges)) < 0.011));
  // DSN
  assert.match(apercuDsn(d.bulletins, d.emp, 2026, 3), /SIMULATION/);
  // fichiers
  for (const t of ["livre", "cotisations", "sepa", "ecritures", "dsn"] as const) { const f = await produireEtat(db, rh, id, t); assert.ok(f && f.contenu.length > 100, t); }
  assert.equal(await produireEtat(db, col, id, "livre"), null);
  const x = await produireEtat(db, rh, id, "livre");
  assert.equal(Buffer.from(x!.contenu as Uint8Array).slice(0, 2).toString(), "PK"); // xlsx = zip
});

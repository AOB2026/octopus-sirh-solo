import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { journalAudit, parametres, utilisateurs } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { PDG_DEFAUT, VERSION_RI } from "./reglement-interieur";

/** Signataire du règlement intérieur : paramètres « entreprise_pdg » et « entreprise_pdg_fonction », sinon valeur fictive par défaut. */
export async function getPdg(db: Db): Promise<{ nom: string; fonction: string }> {
  const l = await db.select().from(parametres).where(inArray(parametres.cle, ["entreprise_pdg", "entreprise_pdg_fonction"]));
  const m = new Map(l.map((x) => [x.cle, x.valeur]));
  return { nom: m.get("entreprise_pdg") || PDG_DEFAUT.nom, fonction: m.get("entreprise_pdg_fonction") || PDG_DEFAUT.fonction };
}
const OBJ = `RI-${VERSION_RI.numero}`;
/** Accusé de prise de connaissance, tracé dans le journal (une fois par version). */
export async function aPrisConnaissance(db: Db, a: Acteur): Promise<Date | null> {
  const [r] = await db.select({ le: journalAudit.creeLe }).from(journalAudit).where(and(eq(journalAudit.action, "ri_pris_connaissance"), eq(journalAudit.objet, OBJ), eq(journalAudit.idUtilisateur, a.idUtilisateur))).limit(1);
  return r?.le ?? null;
}
export async function prendreConnaissance(db: Db, a: Acteur): Promise<void> {
  if (await aPrisConnaissance(db, a)) return;
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "ri_pris_connaissance", objet: OBJ, detail: { version: VERSION_RI.numero } });
}
export async function tauxPriseConnaissance(db: Db): Promise<{ lus: number; total: number }> {
  const [l] = await db.select({ n: sql<number>`count(distinct ${journalAudit.idUtilisateur})` }).from(journalAudit).where(and(eq(journalAudit.action, "ri_pris_connaissance"), eq(journalAudit.objet, OBJ)));
  const [t] = await db.select({ n: sql<number>`count(*)` }).from(utilisateurs).where(eq(utilisateurs.actif, true));
  return { lus: Number(l.n), total: Number(t.n) };
}

import { and, asc, desc, eq, gt, inArray, lte } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, paieRetenues, paieRetenuesPrelevements } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { verifierRetenue, type RetenueActive, type RetenueAppliquee, type TypeRetenue } from "./paie-solde";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const N = (v: unknown) => Number(v);

export type RetenueLigne = { id: number; idCollaborateur: number; type: TypeRetenue; libelle: string; creancier: string; reference: string; montantTotal: number; mensualite: number | null; reste: number; dateDebut: string; statut: string };
const ligne = (r: typeof paieRetenues.$inferSelect): RetenueLigne => ({ id: r.id, idCollaborateur: r.idCollaborateur, type: r.type as TypeRetenue, libelle: r.libelle, creancier: r.creancier ?? "", reference: r.reference ?? "", montantTotal: N(r.montantTotal), mensualite: r.mensualite === null ? null : N(r.mensualite), reste: N(r.reste), dateDebut: r.dateDebut, statut: r.statut });

export async function listerRetenues(db: Db, a: Acteur, idCollaborateur?: number): Promise<RetenueLigne[]> {
  if (a.role !== "RH_ADMIN") return [];
  const l = await db.select().from(paieRetenues).where(idCollaborateur ? eq(paieRetenues.idCollaborateur, idCollaborateur) : undefined).orderBy(desc(paieRetenues.statut), desc(paieRetenues.id));
  return l.map(ligne);
}

export async function creerRetenue(db: Db, a: Acteur, d: { idCollaborateur: number; type: string; libelle: string; creancier: string; reference: string; montantTotal: number; mensualite: number | null; dateDebut: string }): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH peuvent saisir une retenue.");
  const err = verifierRetenue(d);
  if (err) return echec(err);
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idCollaborateur));
  if (!c) return echec("Collaborateur introuvable.");
  if ((d.type === "saisie" || d.type === "opposition" || d.type === "pension") && !d.creancier.trim()) return echec("Le créancier (ou bénéficiaire) est obligatoire pour une saisie, une opposition ou une pension.");
  await db.insert(paieRetenues).values({
    idCollaborateur: d.idCollaborateur, type: d.type, libelle: d.libelle.trim().slice(0, 80), creancier: d.creancier.trim().slice(0, 80) || null, reference: d.reference.trim().slice(0, 60) || null,
    montantTotal: String(d.montantTotal), mensualite: d.mensualite === null ? null : String(d.mensualite), reste: String(d.montantTotal), dateDebut: d.dateDebut,
  });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_retenue_creee", objet: String(d.idCollaborateur), detail: { type: d.type, montantTotal: d.montantTotal } });
  return { ok: true };
}

export async function annulerRetenue(db: Db, a: Acteur, id: number): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  const [r] = await db.select().from(paieRetenues).where(eq(paieRetenues.id, id));
  if (!r) return echec("Retenue introuvable.");
  if (r.statut !== "actif") return echec("Cette retenue n'est plus active.");
  await db.update(paieRetenues).set({ statut: "annulee" }).where(eq(paieRetenues.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_retenue_annulee", objet: String(r.idCollaborateur), detail: { type: r.type, reste: N(r.reste) } });
  return { ok: true };
}

/** Retenues actives à prélever sur le mois (début ≤ fin du mois, reste à payer). */
export async function retenuesActives(db: Db, ids: number[], finMois: string): Promise<Map<number, RetenueActive[]>> {
  const m = new Map<number, RetenueActive[]>();
  if (!ids.length) return m;
  const l = await db.select().from(paieRetenues).where(and(inArray(paieRetenues.idCollaborateur, ids), eq(paieRetenues.statut, "actif"), lte(paieRetenues.dateDebut, finMois), gt(paieRetenues.reste, "0"))).orderBy(asc(paieRetenues.id));
  for (const r of l) (m.get(r.idCollaborateur) ?? m.set(r.idCollaborateur, []).get(r.idCollaborateur)!).push({ id: r.id, type: r.type as TypeRetenue, libelle: r.libelle, mensualite: r.mensualite === null ? null : N(r.mensualite), reste: N(r.reste) });
  return m;
}

type Tx = Pick<Db, "insert" | "update" | "select">;
/** Enregistre les prélèvements d'un bulletin validé et fait baisser le reste dû (retenue soldée à zéro). */
export async function enregistrerPrelevements(tx: Tx, idPeriode: number, appliquees: RetenueAppliquee[]) {
  for (const x of appliquees) {
    const [r] = await tx.select().from(paieRetenues).where(eq(paieRetenues.id, x.id));
    if (!r) continue;
    const reste = Math.max(0, Math.round((N(r.reste) - x.montant) * 100) / 100);
    await tx.insert(paieRetenuesPrelevements).values({ idRetenue: x.id, idPeriode, montant: String(x.montant) });
    await tx.update(paieRetenues).set({ reste: String(reste), statut: reste <= 0 ? "soldee" : "actif" }).where(eq(paieRetenues.id, x.id));
  }
}

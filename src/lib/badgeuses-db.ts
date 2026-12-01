import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { badgeuses, etablissements, journalAudit } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { BADGEUSES_DEMO, REFERENTIEL_ETABLISSEMENTS, controleAjout, indicateurs, nomValide, normaliserNom, typeSite, type StatutBadgeuse } from "./badgeuses";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const rh = (a: Acteur) => a.role === "RH_ADMIN";

/** Charge le référentiel des établissements (idempotent : n'ajoute que les établissements absents). */
export async function assurerEtablissements(db: Db): Promise<number> {
  const deja = new Set((await db.select({ l: etablissements.libelle }).from(etablissements)).map((x) => x.l));
  const aCreer = REFERENTIEL_ETABLISSEMENTS.filter((e) => !deja.has(e.libelle));
  if (aCreer.length) await db.insert(etablissements).values(aCreer);
  return aCreer.length;
}

/**
 * Crée les 6 badgeuses de démonstration (idempotent : une badgeuse déjà présente, repérée par son nom, n'est ni recréée ni modifiée).
 * Dernière synchronisation fictive : le jour de référence, entre 5 h 40 et 6 h 05 (heure de Paris), avant l'ouverture des sites.
 */
export async function assurerBadgeusesDemo(db: Db, ref: string): Promise<number> {
  await assurerEtablissements(db);
  const sites = new Map((await db.select().from(etablissements)).map((e) => [e.libelle, e.id]));
  const deja = new Set((await db.select({ n: badgeuses.nom }).from(badgeuses)).map((x) => x.n));
  const aCreer = BADGEUSES_DEMO.filter((b) => !deja.has(b.nom)).map((b) => {
    const i = BADGEUSES_DEMO.indexOf(b), minutes = 40 + i * 5, h = minutes >= 60 ? 6 : 5, m = minutes % 60;
    return { nom: b.nom, etablissementId: sites.get(b.etablissement)!, statut: "ACTIVE", derniereSynchronisation: new Date(`${ref}T0${h}:${String(m).padStart(2, "0")}:00+01:00`) };
  });
  if (aCreer.length) {
    await db.insert(badgeuses).values(aCreer);
    await db.insert(journalAudit).values({ action: "badgeuses_demo", objet: "badgeuses", detail: { creees: aCreer.map((b) => b.nom) } });
  }
  return aCreer.length;
}

export async function listerEtablissements(db: Db) {
  return db.select().from(etablissements).orderBy(asc(etablissements.ordre), asc(etablissements.id));
}

export type LigneBadgeuse = { id: number; nom: string; statut: StatutBadgeuse; derniereSynchronisation: Date | null; etablissementId: number; etablissement: string; typeSite: string };

/** Badgeuses, filtrées sur le rattachement réel (etablissement_id), et indicateurs calculés sur toutes les badgeuses enregistrées. */
export async function listerBadgeuses(db: Db, a: Acteur, filtre: { etablissementId?: number } = {}) {
  if (!rh(a)) return null;
  const sites = await listerEtablissements(db);
  const toutes: LigneBadgeuse[] = (await db.select({ id: badgeuses.id, nom: badgeuses.nom, statut: badgeuses.statut, derniereSynchronisation: badgeuses.derniereSynchronisation, etablissementId: badgeuses.etablissementId, etablissement: etablissements.libelle, typeSite: etablissements.typeSite })
    .from(badgeuses).innerJoin(etablissements, eq(etablissements.id, badgeuses.etablissementId)).orderBy(asc(etablissements.ordre), asc(badgeuses.nom))) as LigneBadgeuse[];
  const site = filtre.etablissementId ? sites.find((s) => s.id === filtre.etablissementId) ?? null : null;
  return { sites, site, lignes: site ? toutes.filter((b) => b.etablissementId === site.id) : toutes, indicateurs: indicateurs(toutes, sites) };
}

export async function lireBadgeuse(db: Db, a: Acteur, id: number) {
  if (!rh(a)) return null;
  const [b] = await db.select({ id: badgeuses.id, nom: badgeuses.nom, statut: badgeuses.statut, derniereSynchronisation: badgeuses.derniereSynchronisation, createdAt: badgeuses.createdAt, updatedAt: badgeuses.updatedAt, etablissementId: badgeuses.etablissementId, etablissement: etablissements.libelle, typeSite: etablissements.typeSite })
    .from(badgeuses).innerJoin(etablissements, eq(etablissements.id, badgeuses.etablissementId)).where(eq(badgeuses.id, id));
  return b ?? null;
}

/** Ajoute une badgeuse : nom obligatoire et unique, établissement obligatoire, jamais au siège, 2 au plus par site. */
export async function creerBadgeuse(db: Db, a: Acteur, saisie: { nom: string; etablissementId: number }): Promise<Resultat<{ id: number }>> {
  if (!rh(a)) return echec("Réservé à l'administration RH.");
  const nom = normaliserNom(saisie.nom ?? "");
  if (!nom) return echec("Le nom de la badgeuse est obligatoire.");
  if (!nomValide(nom)) return echec("Nom invalide : lettres, chiffres et tirets uniquement (ex. GON-BAD-03).");
  if (!saisie.etablissementId) return echec("L'établissement de rattachement est obligatoire.");
  const [site] = await db.select().from(etablissements).where(eq(etablissements.id, saisie.etablissementId));
  if (!site) return echec("Établissement introuvable dans le référentiel.");
  const [dup] = await db.select({ id: badgeuses.id }).from(badgeuses).where(sql`upper(${badgeuses.nom}) = ${nom}`);
  if (dup) return echec(`Une badgeuse s'appelle déjà ${nom} : le nom doit être unique.`);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(badgeuses).where(eq(badgeuses.etablissementId, site.id));
  const refus = controleAjout(site, Number(n));
  if (refus) return echec(refus);
  const [b] = await db.insert(badgeuses).values({ nom, etablissementId: site.id, statut: "ACTIVE" }).returning({ id: badgeuses.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "badgeuse_creee", objet: `badgeuse:${b.id}`, detail: { nom, etablissement: site.libelle, typeSite: typeSite(site.libelle) } });
  return { ok: true, id: b.id };
}

import { and, count, desc, eq, gte, ilike, inArray, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, utilisateurs } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { ajouterJours } from "./gta";
import { actionsConnues, actionsDeCategorie, categorieAction, horodatage, libelleAction, resumerDetail } from "./journal";

export type FiltresJournal = { categorie?: string; action?: string; utilisateur?: number; du?: string; au?: string; q?: string; page?: number };
export const PAR_PAGE_JOURNAL = 50;
export const MAX_EXPORT = 5000;
const dateOk = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);

function condition(f: FiltresJournal): SQL | undefined {
  const motif = f.q?.trim() ? `%${f.q.trim().replace(/[%_]/g, "")}%` : null;
  const du = dateOk(f.du), au = dateOk(f.au);
  const actions = f.categorie ? actionsDeCategorie(f.categorie) : null;
  return and(
    f.action ? eq(journalAudit.action, f.action) : undefined,
    // « Autre » = toute action absente des catégories connues
    f.categorie === "Autre" ? and(notInArray(journalAudit.action, actionsConnues), sql`${journalAudit.action} not like 'entretien\_%'`) : actions && actions.length ? inArray(journalAudit.action, actions) : undefined,
    f.utilisateur ? eq(journalAudit.idUtilisateur, f.utilisateur) : undefined,
    du ? gte(journalAudit.creeLe, new Date(`${du}T00:00:00+01:00`)) : undefined,
    au ? lt(journalAudit.creeLe, new Date(`${ajouterJours(au, 1)}T00:00:00+01:00`)) : undefined,
    motif ? or(ilike(journalAudit.action, motif), ilike(journalAudit.objet, motif), ilike(utilisateurs.email, motif), ilike(collaborateurs.nom, motif), ilike(collaborateurs.prenom, motif)) : undefined,
  );
}

const colonnes = {
  id: journalAudit.id, creeLe: journalAudit.creeLe, action: journalAudit.action, objet: journalAudit.objet, detail: journalAudit.detail, substitution: journalAudit.parSubstitutionDe,
  idUtilisateur: journalAudit.idUtilisateur, email: utilisateurs.email, role: utilisateurs.role, nom: collaborateurs.nom, prenom: collaborateurs.prenom,
};
const base = (db: Db) => db.select(colonnes).from(journalAudit).leftJoin(utilisateurs, eq(utilisateurs.id, journalAudit.idUtilisateur)).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, utilisateurs.idCollaborateur));

export type LigneJournal = Awaited<ReturnType<typeof rechercherJournal>> extends infer R ? (R extends { lignes: (infer L)[] } ? L : never) : never;

/** Journal consultable : RH uniquement. */
export async function rechercherJournal(db: Db, a: Acteur, f: FiltresJournal) {
  if (a.role !== "RH_ADMIN") return null;
  const where = condition(f);
  const [{ total }] = await db.select({ total: count() }).from(journalAudit).leftJoin(utilisateurs, eq(utilisateurs.id, journalAudit.idUtilisateur)).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, utilisateurs.idCollaborateur)).where(where);
  const page = Math.max(1, f.page ?? 1);
  const l = await base(db).where(where).orderBy(desc(journalAudit.creeLe), desc(journalAudit.id)).limit(PAR_PAGE_JOURNAL).offset((page - 1) * PAR_PAGE_JOURNAL);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAR_PAGE_JOURNAL)), lignes: l.map(vue) };
}

function vue(x: { id: number; creeLe: Date; action: string; objet: string | null; detail: unknown; substitution: number | null; idUtilisateur: number | null; email: string | null; role: string | null; nom: string | null; prenom: string | null }) {
  return { id: x.id, quand: horodatage(x.creeLe), creeLe: x.creeLe, action: x.action, libelle: libelleAction(x.action), categorie: categorieAction(x.action), objet: x.objet ?? "", detail: resumerDetail(x.detail), substitution: x.substitution,
    auteur: x.prenom ? `${x.prenom} ${x.nom}` : x.email ?? (x.idUtilisateur ? `Utilisateur n°${x.idUtilisateur}` : "Système ou visiteur"), role: x.role };
}

/** Utilisateurs apparaissant dans le journal (pour le filtre). */
export async function auteursJournal(db: Db, a: Acteur) {
  if (a.role !== "RH_ADMIN") return [];
  return db.selectDistinct({ id: utilisateurs.id, email: utilisateurs.email, nom: collaborateurs.nom, prenom: collaborateurs.prenom })
    .from(journalAudit).innerJoin(utilisateurs, eq(utilisateurs.id, journalAudit.idUtilisateur)).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, utilisateurs.idCollaborateur)).orderBy(collaborateurs.nom);
}

/** Synthèse en tête de page : activité récente et signaux de sécurité. */
export async function syntheseJournal(db: Db, a: Acteur, maintenant = new Date()) {
  if (a.role !== "RH_ADMIN") return null;
  const il = (h: number) => new Date(maintenant.getTime() - h * 3600_000);
  const n = async (extra: SQL | undefined, depuis: Date) => (await db.select({ n: count() }).from(journalAudit).where(and(gte(journalAudit.creeLe, depuis), extra)))[0].n;
  const parAction = await db.select({ action: journalAudit.action, n: sql<number>`count(*)::int` }).from(journalAudit).where(gte(journalAudit.creeLe, il(24 * 7))).groupBy(journalAudit.action).orderBy(desc(sql`count(*)`)).limit(5);
  return {
    evenements24h: await n(undefined, il(24)), evenements7j: await n(undefined, il(24 * 7)),
    echecsConnexion24h: await n(eq(journalAudit.action, "connexion_echec"), il(24)), connexions7j: await n(eq(journalAudit.action, "connexion"), il(24 * 7)),
    telechargements7j: await n(eq(journalAudit.action, "document_telecharge"), il(24 * 7)), exports7j: await n(inArray(journalAudit.action, ["export", "paie_export_csv", "pilotage_export_csv", "visites_export_csv", "journal_export"]), il(24 * 7)),
    topActions: parAction.map((x) => ({ libelle: libelleAction(x.action), n: x.n })),
  };
}

const neutre = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const cellule = (s: string) => { const t = neutre(s); return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** Export CSV du journal filtré (5 000 lignes maximum), lui-même tracé. */
export async function exporterJournalCsv(db: Db, a: Acteur, f: FiltresJournal): Promise<string | null> {
  if (a.role !== "RH_ADMIN") return null;
  const l = (await base(db).where(condition(f)).orderBy(desc(journalAudit.creeLe), desc(journalAudit.id)).limit(MAX_EXPORT)).map(vue);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "journal_export", detail: { lignes: l.length, filtres: f } });
  const lignes = ["date;auteur;role;categorie;action;objet;detail", ...l.map((x) => [x.quand, x.auteur, x.role ?? "", x.categorie, x.libelle, x.objet, x.detail].map(cellule).join(";"))];
  return "﻿" + lignes.join("\r\n") + "\r\n";
}

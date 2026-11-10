import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { clesApi, collaborateurs, journalAudit, parametres, robotExecutions, utilisateurs } from "@/db/schema";
import { verifierMotDePasse } from "./password";
import { compteVerrouille } from "./compte-db";
import { getDateReference } from "./parametres";
import { cyclesEnVigueur, listerCycles, type Auteur } from "./cycles-db";

/** Accès des applications tierces au SIRH (lot 29) : outil de tickets et robot. Chaque clé a des droits limités (portées). */
export const PORTEES = { authentification: "Vérifier l'identité d'un utilisateur", lecture: "Lire le référentiel (cycles, équipes)", cycles: "Changer les cycles horaires" } as const;
export type Portee = keyof typeof PORTEES;
export type CleVerifiee = { nom: string; portees: Portee[] };

const empreinteDe = (cle: string) => createHash("sha256").update(cle).digest("hex");
const egal = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export async function creerCle(db: Db, a: Auteur, nom: string, portees: string[]): Promise<{ ok: true; cle: string } | { ok: false; erreur: string }> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Action réservée aux RH." };
  const n = nom.trim().slice(0, 60);
  if (!n) return { ok: false, erreur: "Donnez un nom à la clé (exemple : Robot cycles horaires)." };
  const p = portees.filter((x): x is Portee => x in PORTEES);
  if (p.length === 0) return { ok: false, erreur: "Choisissez au moins un droit." };
  const cle = `oct_${randomBytes(30).toString("base64url")}`;
  await db.insert(clesApi).values({ nom: n, prefixe: cle.slice(0, 8), empreinte: empreinteDe(cle), portees: p });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "cle_api_creee", objet: n, detail: { portees: p } });
  return { ok: true, cle };
}
export async function revoquerCle(db: Db, a: Auteur, id: number): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Action réservée aux RH." };
  const [c] = await db.select().from(clesApi).where(eq(clesApi.id, id));
  if (!c || !c.actif) return { ok: false, erreur: "Clé introuvable ou déjà révoquée." };
  await db.update(clesApi).set({ actif: false }).where(eq(clesApi.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "cle_api_revoquee", objet: c.nom });
  return { ok: true };
}
export async function listerCles(db: Db) {
  return (await db.select().from(clesApi).orderBy(desc(clesApi.id))).map((c) => ({ id: c.id, nom: c.nom, prefixe: c.prefixe, portees: c.portees as Portee[], actif: c.actif, creeLe: c.creeLe, dernierUsageLe: c.dernierUsageLe }));
}

/** Vérifie l'en-tête « Authorization: Bearer … ». La clé d'environnement ROBOT_API_KEY (24 caractères au moins) a tous les droits. */
export async function verifierCle(db: Db, autorisation: string | null, portee: Portee): Promise<CleVerifiee | null> {
  const m = /^Bearer\s+(\S{24,200})$/.exec(autorisation ?? "");
  if (!m) return null;
  const cle = m[1];
  const env = process.env.ROBOT_API_KEY;
  if (env && env.length >= 24 && egal(cle, env)) return { nom: "Clé d'environnement", portees: Object.keys(PORTEES) as Portee[] };
  const [c] = await db.select().from(clesApi).where(and(eq(clesApi.empreinte, empreinteDe(cle)), eq(clesApi.actif, true)));
  if (!c || !(c.portees as string[]).includes(portee)) return null;
  await db.update(clesApi).set({ dernierUsageLe: new Date() }).where(eq(clesApi.id, c.id));
  return { nom: c.nom, portees: c.portees as Portee[] };
}

// Limite simple en mémoire : 240 appels par minute et par clé.
const compteurs = new Map<string, { t: number; n: number }>();
export function tropDAppels(nomCle: string, maintenant = Date.now()): boolean {
  const c = compteurs.get(nomCle);
  if (!c || maintenant - c.t > 60_000) { compteurs.set(nomCle, { t: maintenant, n: 1 }); return false; }
  return ++c.n > 240;
}

export async function journaliserRobot(db: Db, cle: string, action: string, statut: string, reference: string | null, detail: unknown) {
  await db.insert(robotExecutions).values({ cle, action, statut, reference, detail: detail as object });
}
export async function dernieresExecutions(db: Db, n = 50) {
  return db.select().from(robotExecutions).orderBy(desc(robotExecutions.id)).limit(n);
}

export type UtilisateurApi = { idUtilisateur: number; idCollaborateur: number | null; email: string; role: string; prenom: string; nom: string; service: string | null };
/** Vérification d'identité pour l'outil de tickets : mêmes règles que la connexion au SIRH (verrouillage après 5 échecs, journal). */
export async function authentifierPourApi(db: Db, email: string, motDePasse: string): Promise<{ ok: true; utilisateur: UtilisateurApi } | { ok: false; erreur: string; verrouille?: boolean }> {
  const e = email.trim().toLowerCase();
  const MESSAGE = "Adresse e-mail ou mot de passe incorrect.";
  if (!e || !motDePasse || e.length > 200 || motDePasse.length > 200) return { ok: false, erreur: MESSAGE };
  if (await compteVerrouille(db, e)) return { ok: false, erreur: "Trop de tentatives. Réessayez dans 15 minutes.", verrouille: true };
  const [u] = await db.select().from(utilisateurs).where(sql`lower(${utilisateurs.email}) = ${e}`);
  const ok = u && u.actif && (await verifierMotDePasse(motDePasse, u.motDePasseHash));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 300));
    await db.insert(journalAudit).values({ idUtilisateur: u?.id ?? null, action: "connexion_echec", objet: e, detail: { via: "api" } });
    return { ok: false, erreur: MESSAGE };
  }
  await db.insert(journalAudit).values({ idUtilisateur: u.id, action: "connexion_api", detail: { via: "outil de tickets" } });
  return { ok: true, utilisateur: await profil(db, u) };
}
async function profil(db: Db, u: typeof utilisateurs.$inferSelect): Promise<UtilisateurApi> {
  const [c] = u.idCollaborateur ? await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, u.idCollaborateur)) : [];
  return { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, email: u.email, role: u.role, prenom: c?.prenom ?? "", nom: c?.nom ?? "", service: c?.codeService ?? null };
}

/**
 * Référentiel pour l'outil de tickets, limité à ce que l'utilisateur a le droit de voir dans le SIRH :
 * RH = tous les salariés en poste ; manager = son équipe directe ; collaborateur = lui-même. Données minimales, aucun salaire.
 */
export async function referentiel(db: Db, idUtilisateur: number) {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.id, idUtilisateur));
  if (!u || !u.actif) return null;
  const date = (await getDateReference(db)).date;
  const tous = await db.select().from(collaborateurs).where(eq(collaborateurs.statut, "en_poste")).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  const visibles = tous.filter((c) => c.typeContrat !== "Freelance" && (u.role === "RH_ADMIN" || (u.role === "MANAGER" && c.idManager === u.idCollaborateur) || c.idCollaborateur === u.idCollaborateur));
  const enVigueur = await cyclesEnVigueur(db, visibles.map((c) => c.idCollaborateur), date);
  const cycles = (await listerCycles(db, { actifsSeulement: true })).map((c) => ({ code: c.code, libelle: c.libelle, description: c.description, heures: c.heures }));
  return {
    dateReference: date, utilisateur: await profil(db, u), cycles,
    collaborateurs: visibles.map((c) => ({ id: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, contrat: c.typeContrat, tauxTemps: Number(c.tauxTempsTravail), cycle: enVigueur.get(c.idCollaborateur)?.code ?? null })),
  };
}

// ───────────── Adresse du Guichet RH ─────────────
const CLE_GUICHET = "guichet_url";
const urlValide = (u: string) => { try { const x = new URL(u); return (x.protocol === "https:" || x.hostname === "localhost" || x.hostname === "127.0.0.1") && u.length < 200 ? x.origin : null; } catch { return null; } };
/** Adresse publique du Guichet : variable TICKETS_URL si elle existe, sinon l'adresse que le Guichet a annoncée lors d'un appel authentifié. */
export async function getGuichetUrl(db: Db): Promise<string | null> {
  if (process.env.TICKETS_URL) return urlValide(process.env.TICKETS_URL);
  const [p] = await db.select().from(parametres).where(eq(parametres.cle, CLE_GUICHET));
  return typeof p?.valeur === "string" ? urlValide(p.valeur) : null;
}
export async function annoncerGuichet(db: Db, annonce: string | null): Promise<void> {
  const u = annonce ? urlValide(annonce) : null;
  if (!u) return;
  const [p] = await db.select().from(parametres).where(eq(parametres.cle, CLE_GUICHET));
  if (p?.valeur === u) return;
  await db.insert(parametres).values({ cle: CLE_GUICHET, valeur: u }).onConflictDoUpdate({ target: parametres.cle, set: { valeur: u } });
}

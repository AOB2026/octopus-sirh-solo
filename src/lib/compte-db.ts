import { randomInt } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { collaborateurs, journalAudit, utilisateurs } from "@/db/schema";
import type { Db } from "@/db/connect";
import { hasherMotDePasse, verifierMotDePasse } from "./password";

export const MOT_DE_PASSE_PAR_DEFAUT = process.env.DEMO_PASSWORD ?? "Octopus!2026";
export const ECHECS_MAX = 5;
export const FENETRE_MS = 15 * 60 * 1000;

/** Règle de robustesse : 10 caractères minimum, au moins une lettre et un chiffre, différent de l'actuel et du mot de passe initial. */
export function erreurNouveauMotDePasse(nouveau: string, actuel: string): string | null {
  if (nouveau.length < 10) return "Le nouveau mot de passe doit contenir au moins 10 caractères.";
  if (nouveau.length > 200) return "Le nouveau mot de passe est trop long.";
  if (!/[A-Za-zÀ-ÿ]/.test(nouveau) || !/[0-9]/.test(nouveau)) return "Le nouveau mot de passe doit contenir au moins une lettre et un chiffre.";
  if (nouveau === actuel) return "Le nouveau mot de passe doit être différent de l'actuel.";
  if (nouveau === MOT_DE_PASSE_PAR_DEFAUT) return "Choisissez un mot de passe différent du mot de passe initial.";
  return null;
}

export async function changerMotDePasse(db: Db, idUtilisateur: number, actuel: string, nouveau: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.id, idUtilisateur));
  if (!u || !u.actif) return { ok: false, erreur: "Compte introuvable." };
  if (!(await verifierMotDePasse(actuel, u.motDePasseHash))) {
    await db.insert(journalAudit).values({ idUtilisateur, action: "mdp_changement_refuse" });
    return { ok: false, erreur: "Le mot de passe actuel est incorrect." };
  }
  const e = erreurNouveauMotDePasse(nouveau, actuel);
  if (e) return { ok: false, erreur: e };
  await db.update(utilisateurs).set({ motDePasseHash: await hasherMotDePasse(nouveau), mdpAChanger: false }).where(eq(utilisateurs.id, idUtilisateur));
  await db.insert(journalAudit).values({ idUtilisateur, action: "mdp_change" });
  return { ok: true };
}

/** Verrouillage temporaire : 5 échecs en 15 minutes sur la même adresse. Un déblocage par un administrateur RH remet le compteur à zéro. */
export async function compteVerrouille(db: Db, email: string, maintenant = new Date()): Promise<boolean> {
  let depuis = new Date(maintenant.getTime() - FENETRE_MS);
  const [d] = await db.select({ t: sql<Date | null>`max(${journalAudit.creeLe})` }).from(journalAudit).where(and(eq(journalAudit.action, "compte_debloque"), eq(journalAudit.objet, email)));
  if (d?.t && new Date(d.t) > depuis) depuis = new Date(d.t);
  const [r] = await db.select({ n: count() }).from(journalAudit)
    .where(and(eq(journalAudit.action, "connexion_echec"), eq(journalAudit.objet, email), gt(journalAudit.creeLe, depuis)));
  return Number(r?.n ?? 0) >= ECHECS_MAX;
}

/* ---------------- Administration des comptes (réservée aux administrateurs RH) ---------------- */

export type ActeurCompte = { idUtilisateur: number; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" };
type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };

/** Mot de passe provisoire lisible : sans caractères ambigus (0/O, 1/l/I), avec au moins une lettre et un chiffre. */
export function genererMotDePasseProvisoire(): string {
  const lettres = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz", chiffres = "23456789";
  const c = Array.from({ length: 11 }, () => lettres[randomInt(lettres.length)]);
  const pos = new Set<number>();
  while (pos.size < 3) pos.add(randomInt(11));
  for (const i of pos) c[i] = chiffres[randomInt(chiffres.length)];
  return `${c.slice(0, 4).join("")}-${c.slice(4, 8).join("")}-${c.slice(8).join("")}`;
}

export async function listerComptes(db: Db, filtre: { q?: string; role?: string; etat?: string } = {}) {
  const lignes = await db.select({
    id: utilisateurs.id, email: utilisateurs.email, role: utilisateurs.role, actif: utilisateurs.actif, mdpAChanger: utilisateurs.mdpAChanger,
    idCollaborateur: utilisateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService,
  }).from(utilisateurs).leftJoin(collaborateurs, eq(utilisateurs.idCollaborateur, collaborateurs.idCollaborateur))
    .orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  const q = (filtre.q ?? "").trim().toLowerCase();
  const filtrees = lignes.filter((l) =>
    (!q || `${l.prenom ?? ""} ${l.nom ?? ""} ${l.email}`.toLowerCase().includes(q)) &&
    (!filtre.role || l.role === filtre.role) &&
    (!filtre.etat || (filtre.etat === "actif" ? l.actif : filtre.etat === "inactif" ? !l.actif : filtre.etat === "a_changer" ? l.mdpAChanger : true)));
  // Comptes verrouillés : calculé seulement pour les lignes affichées (peu de comptes concernés).
  const verrous = new Set<string>();
  const echecs = await db.select({ email: journalAudit.objet }).from(journalAudit)
    .where(and(eq(journalAudit.action, "connexion_echec"), gt(journalAudit.creeLe, new Date(Date.now() - FENETRE_MS))));
  for (const e of new Set(echecs.map((x) => x.email ?? ""))) if (e && (await compteVerrouille(db, e))) verrous.add(e);
  return filtrees.map((l) => ({ ...l, verrouille: verrous.has(l.email.toLowerCase()) }));
}

async function cible(db: Db, id: number) {
  const [u] = await db.select().from(utilisateurs).where(eq(utilisateurs.id, id));
  return u;
}

/** Remplace le mot de passe par un mot de passe provisoire (affiché une seule fois à l'administrateur) et impose un changement à la prochaine connexion. */
export async function reinitialiserMotDePasse(db: Db, a: ActeurCompte, idCible: number): Promise<Res<{ motDePasse: string; email: string }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé aux administrateurs RH." };
  const u = await cible(db, idCible);
  if (!u) return { ok: false, erreur: "Compte introuvable." };
  if (u.id === a.idUtilisateur) return { ok: false, erreur: "Pour votre propre mot de passe, utilisez « Mon compte »." };
  const motDePasse = genererMotDePasseProvisoire();
  await db.update(utilisateurs).set({ motDePasseHash: await hasherMotDePasse(motDePasse), mdpAChanger: true }).where(eq(utilisateurs.id, idCible));
  await db.insert(journalAudit).values([
    { idUtilisateur: a.idUtilisateur, action: "mdp_reinitialise", objet: String(idCible), detail: { email: u.email } },
    { idUtilisateur: a.idUtilisateur, action: "compte_debloque", objet: u.email.toLowerCase() },
  ]);
  return { ok: true, motDePasse, email: u.email };
}

export async function debloquerCompte(db: Db, a: ActeurCompte, idCible: number): Promise<Res> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé aux administrateurs RH." };
  const u = await cible(db, idCible);
  if (!u) return { ok: false, erreur: "Compte introuvable." };
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "compte_debloque", objet: u.email.toLowerCase(), detail: { idCible } });
  return { ok: true };
}

/** Désactive ou réactive un compte (départ, suspension). Un administrateur ne peut pas désactiver son propre compte, ni le dernier compte administrateur actif. */
export async function basculerActivation(db: Db, a: ActeurCompte, idCible: number, actif: boolean): Promise<Res> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé aux administrateurs RH." };
  const u = await cible(db, idCible);
  if (!u) return { ok: false, erreur: "Compte introuvable." };
  if (!actif && u.id === a.idUtilisateur) return { ok: false, erreur: "Vous ne pouvez pas désactiver votre propre compte." };
  if (!actif && u.role === "RH_ADMIN") {
    const [r] = await db.select({ n: count() }).from(utilisateurs).where(and(eq(utilisateurs.role, "RH_ADMIN"), eq(utilisateurs.actif, true)));
    if (Number(r?.n ?? 0) <= 1) return { ok: false, erreur: "Il doit rester au moins un administrateur RH actif." };
  }
  await db.update(utilisateurs).set({ actif }).where(eq(utilisateurs.id, idCible));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: actif ? "compte_reactive" : "compte_desactive", objet: String(idCible), detail: { email: u.email } });
  return { ok: true };
}

export async function changerRole(db: Db, a: ActeurCompte, idCible: number, role: string): Promise<Res> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé aux administrateurs RH." };
  if (!["RH_ADMIN", "MANAGER", "COLLABORATEUR"].includes(role)) return { ok: false, erreur: "Rôle inconnu." };
  const u = await cible(db, idCible);
  if (!u) return { ok: false, erreur: "Compte introuvable." };
  if (u.id === a.idUtilisateur) return { ok: false, erreur: "Vous ne pouvez pas modifier votre propre rôle." };
  if (u.role === "RH_ADMIN" && role !== "RH_ADMIN") {
    const [r] = await db.select({ n: count() }).from(utilisateurs).where(and(eq(utilisateurs.role, "RH_ADMIN"), eq(utilisateurs.actif, true)));
    if (Number(r?.n ?? 0) <= 1) return { ok: false, erreur: "Il doit rester au moins un administrateur RH actif." };
  }
  await db.update(utilisateurs).set({ role }).where(eq(utilisateurs.id, idCible));
  if (u.idCollaborateur !== null) await db.update(collaborateurs).set({ profilAcces: role }).where(eq(collaborateurs.idCollaborateur, u.idCollaborateur));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "role_modifie", objet: String(idCible), detail: { de: u.role, vers: role } });
  return { ok: true };
}

export async function journalDeSecurite(db: Db, limite = 40) {
  return db.select({ id: journalAudit.id, action: journalAudit.action, objet: journalAudit.objet, creeLe: journalAudit.creeLe, idUtilisateur: journalAudit.idUtilisateur })
    .from(journalAudit).where(inArray(journalAudit.action, ["connexion", "connexion_echec", "mdp_change", "mdp_reinitialise", "compte_debloque", "compte_desactive", "compte_reactive", "role_modifie"]))
    .orderBy(desc(journalAudit.creeLe), desc(journalAudit.id)).limit(limite);
}

/* ---------------- Lot 72 : compte de connexion d'un nouveau salarié ---------------- */

/** Collaborateurs actifs sans compte de connexion (ex. profil créé depuis un contrat signé). */
export async function collaborateursSansCompte(db: Db) {
  const avec = new Set((await db.select({ c: utilisateurs.idCollaborateur }).from(utilisateurs)).map((x) => x.c));
  return (await db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, email: collaborateurs.email, service: collaborateurs.codeService, role: collaborateurs.profilAcces })
    .from(collaborateurs).orderBy(asc(collaborateurs.nom))).filter((c) => !avec.has(c.id));
}

/** Crée le compte de connexion d'un collaborateur, avec un mot de passe provisoire à changer à la première connexion (affiché une seule fois). */
export async function creerCompteCollaborateur(db: Db, a: ActeurCompte, idCollaborateur: number): Promise<Res<{ motDePasse: string; email: string; idUtilisateur: number }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé aux administrateurs RH." };
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  if (!c) return { ok: false, erreur: "Collaborateur introuvable." };
  const [existe] = await db.select({ id: utilisateurs.id }).from(utilisateurs).where(eq(utilisateurs.idCollaborateur, idCollaborateur));
  if (existe) return { ok: false, erreur: "Ce collaborateur a déjà un compte." };
  const [pris] = await db.select({ id: utilisateurs.id }).from(utilisateurs).where(sql`lower(${utilisateurs.email}) = ${c.email.toLowerCase()}`);
  if (pris) return { ok: false, erreur: `L'adresse ${c.email} est déjà utilisée par un autre compte.` };
  const motDePasse = genererMotDePasseProvisoire();
  const role = (["RH_ADMIN", "MANAGER", "COLLABORATEUR"].includes(c.profilAcces) ? c.profilAcces : "COLLABORATEUR") as ActeurCompte["role"];
  const [u] = await db.insert(utilisateurs).values({ idCollaborateur, email: c.email, motDePasseHash: await hasherMotDePasse(motDePasse), role, mdpAChanger: true }).returning({ id: utilisateurs.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "compte_cree", objet: String(u.id), detail: { email: c.email, idCollaborateur } });
  return { ok: true, motDePasse, email: c.email, idUtilisateur: u.id };
}

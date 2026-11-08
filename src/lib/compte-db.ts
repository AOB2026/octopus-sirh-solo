import { and, count, eq, gt } from "drizzle-orm";
import { journalAudit, utilisateurs } from "@/db/schema";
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

/** Verrouillage temporaire : 5 échecs en 15 minutes sur la même adresse. Compromis : l'adresse visée est bloquée même pour son propriétaire pendant la fenêtre. */
export async function compteVerrouille(db: Db, email: string, maintenant = new Date()): Promise<boolean> {
  const depuis = new Date(maintenant.getTime() - FENETRE_MS);
  const [r] = await db.select({ n: count() }).from(journalAudit)
    .where(and(eq(journalAudit.action, "connexion_echec"), eq(journalAudit.objet, email), gt(journalAudit.creeLe, depuis)));
  return Number(r?.n ?? 0) >= ECHECS_MAX;
}

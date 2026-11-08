import { and, desc, eq, count, inArray } from "drizzle-orm";
import { notifications, utilisateurs } from "@/db/schema";
import type { Db } from "@/db/connect";

export type NouvelleNotification = { titre: string; message?: string; lien?: string };

/** Crée une notification pour chaque destinataire (doublons ignorés). Ne lève jamais d'erreur : une notification ratée ne doit pas bloquer l'action métier. */
export async function notifier(db: Db, idsUtilisateurs: number[], n: NouvelleNotification): Promise<void> {
  const ids = [...new Set(idsUtilisateurs)];
  if (ids.length === 0) return;
  try {
    await db.insert(notifications).values(ids.map((id) => ({ idUtilisateur: id, titre: n.titre.slice(0, 160), message: n.message?.slice(0, 400) ?? null, lien: n.lien ?? null })));
  } catch { /* volontairement silencieux */ }
}

export async function utilisateursDeCollaborateurs(db: Db, idsCollaborateurs: (number | null | undefined)[]): Promise<number[]> {
  const ids = idsCollaborateurs.filter((x): x is number => typeof x === "number");
  if (ids.length === 0) return [];
  const r = await db.select({ id: utilisateurs.id }).from(utilisateurs).where(and(inArray(utilisateurs.idCollaborateur, ids), eq(utilisateurs.actif, true)));
  return r.map((x) => x.id);
}

export async function utilisateursRH(db: Db): Promise<number[]> {
  const r = await db.select({ id: utilisateurs.id }).from(utilisateurs).where(and(eq(utilisateurs.role, "RH_ADMIN"), eq(utilisateurs.actif, true)));
  return r.map((x) => x.id);
}

export async function compterNonLues(db: Db, idUtilisateur: number): Promise<number> {
  const [r] = await db.select({ n: count() }).from(notifications).where(and(eq(notifications.idUtilisateur, idUtilisateur), eq(notifications.lue, false)));
  return Number(r?.n ?? 0);
}

export async function listerNotifications(db: Db, idUtilisateur: number, limite = 60) {
  return db.select().from(notifications).where(eq(notifications.idUtilisateur, idUtilisateur)).orderBy(desc(notifications.creeLe), desc(notifications.id)).limit(limite);
}

export async function marquerToutesLues(db: Db, idUtilisateur: number): Promise<void> {
  await db.update(notifications).set({ lue: true }).where(and(eq(notifications.idUtilisateur, idUtilisateur), eq(notifications.lue, false)));
}

export async function marquerLue(db: Db, idUtilisateur: number, id: number): Promise<void> {
  await db.update(notifications).set({ lue: true }).where(and(eq(notifications.id, id), eq(notifications.idUtilisateur, idUtilisateur)));
}

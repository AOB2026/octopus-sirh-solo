import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { gtaBadgeages, journalAudit } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { periodeCloturee } from "./gta-temps-db";

/**
 * Badgeuse virtuelle (lot 76) : le salarié badge son entrée ou sa sortie depuis le portail ou son téléphone.
 * Le sens alterne automatiquement (entrée, sortie, entrée…) ; l'heure est celle du serveur (Europe/Paris), jamais saisie.
 * Origine « virtuelle », terminal « BADGEUSE-VIRTUELLE » : visible et contrôlable dans la GTA comme un badgeage physique.
 */
export const TERMINAL_VIRTUEL = "BADGEUSE-VIRTUELLE";
export type BadgeJour = { heure: string; sens: "E" | "S"; origine: string };

export function heureParis(d = new Date()): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false }).format(d).replace(/\s/g, "");
}

export async function badgesDuJour(db: Db, idCollaborateur: number, date: string): Promise<BadgeJour[]> {
  const l = await db.select({ heure: gtaBadgeages.heure, sens: gtaBadgeages.sens, origine: gtaBadgeages.origine }).from(gtaBadgeages)
    .where(and(eq(gtaBadgeages.idCollaborateur, idCollaborateur), eq(gtaBadgeages.date, date), eq(gtaBadgeages.statut, "actif"))).orderBy(asc(gtaBadgeages.heure), asc(gtaBadgeages.id));
  return l.map((x) => ({ heure: x.heure, sens: x.sens as "E" | "S", origine: x.origine }));
}

/** Minutes travaillées à partir des paires entrée/sortie ; une entrée sans sortie compte jusqu'à `maintenant` (HH:MM). */
export function minutesTravaillees(b: BadgeJour[], maintenant?: string): number {
  const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  let total = 0, entree: number | null = null;
  for (const x of b) {
    if (x.sens === "E") entree = m(x.heure);
    else if (entree !== null) { total += Math.max(0, m(x.heure) - entree); entree = null; }
  }
  if (entree !== null && maintenant) total += Math.max(0, m(maintenant) - entree);
  return total;
}
export const prochainSens = (b: BadgeJour[]): "E" | "S" => (b.length && b[b.length - 1].sens === "E" ? "S" : "E");

export async function badgerVirtuel(db: Db, a: Acteur, date: string, heure = heureParis()): Promise<Resultat<{ sens: "E" | "S"; heure: string }>> {
  if (a.idCollaborateur === null) return { ok: false, erreur: "Compte sans dossier salarié : badgeage impossible." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(heure)) return { ok: false, erreur: "Date ou heure invalide." };
  if (await periodeCloturee(db, date)) return { ok: false, erreur: "Période GTA clôturée : badgeage impossible, contactez la RH." };
  const b = await badgesDuJour(db, a.idCollaborateur, date);
  const dernier = b[b.length - 1];
  if (dernier && dernier.heure === heure) return { ok: false, erreur: "Badgeage déjà enregistré à cette minute." };
  const sens = prochainSens(b);
  await db.insert(gtaBadgeages).values({ idCollaborateur: a.idCollaborateur, date, heure, sens, terminal: TERMINAL_VIRTUEL, origine: "virtuel", idAuteur: a.idUtilisateur });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_badgeage_virtuel", objet: String(a.idCollaborateur), detail: { date, heure, sens } });
  return { ok: true, sens, heure };
}

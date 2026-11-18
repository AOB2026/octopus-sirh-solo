import { eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { journalAudit, preferencesUtilisateurs } from "@/db/schema";

/** Préférences personnelles (lots 43 à 45). Chacun ne lit et ne modifie que les siennes. */
export * from "./preferences-const";
import { ABONNEMENTS, PREF_DEFAUT, type Abonnement, type Preferences } from "./preferences-const";

export async function lirePreferences(db: Db, idUtilisateur: number): Promise<Preferences> {
  const [p] = await db.select().from(preferencesUtilisateurs).where(eq(preferencesUtilisateurs.idUtilisateur, idUtilisateur));
  if (!p) return { ...PREF_DEFAUT };
  return { langue: p.langue === "en" ? "en" : "fr", photo: p.photo, favoris: (p.favoris as string[]) ?? [], groupesReplies: (p.groupesReplies as string[]) ?? [], voletDroit: p.voletDroit, abonnements: ((p.abonnements as string[]) ?? []).filter((x): x is Abonnement => x in ABONNEMENTS) };
}

const CHEMIN = /^\/[a-z0-9\-/?=&]{1,60}$/;
export async function ecrirePreferences(db: Db, idUtilisateur: number, maj: Partial<Preferences>): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (maj.langue !== undefined && maj.langue !== "fr" && maj.langue !== "en") return { ok: false, erreur: "Langue non prise en charge." };
  if (maj.favoris && (maj.favoris.length > 20 || maj.favoris.some((f) => !CHEMIN.test(f)))) return { ok: false, erreur: "Favoris invalides." };
  if (maj.groupesReplies && (maj.groupesReplies.length > 20 || maj.groupesReplies.some((g) => typeof g !== "string" || g.length > 40))) return { ok: false, erreur: "Catégories invalides." };
  if (maj.abonnements && maj.abonnements.some((x) => !(x in ABONNEMENTS))) return { ok: false, erreur: "Abonnement inconnu." };
  if (maj.photo) {
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(maj.photo)) return { ok: false, erreur: "Image PNG, JPEG ou WebP attendue." };
    if (maj.photo.length > 400_000) return { ok: false, erreur: "Photo trop lourde (300 Ko au plus)." };
  }
  const actuel = await lirePreferences(db, idUtilisateur);
  const v = { ...actuel, ...maj };
  await db.insert(preferencesUtilisateurs).values({ idUtilisateur, ...v, modifieLe: new Date() })
    .onConflictDoUpdate({ target: preferencesUtilisateurs.idUtilisateur, set: { ...v, modifieLe: new Date() } });
  if (maj.photo !== undefined || maj.langue !== undefined) await db.insert(journalAudit).values({ idUtilisateur, action: "preferences_modifiees", detail: { photo: maj.photo !== undefined ? (maj.photo ? "ajoutée" : "retirée") : undefined, langue: maj.langue } });
  return { ok: true };
}

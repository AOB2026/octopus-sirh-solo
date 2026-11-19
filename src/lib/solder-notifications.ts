import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { Db } from "@/db/connect";
import { notifications } from "@/db/schema";

/**
 * Après une action réussie (validation, refus, prise en charge…), les notifications de l'utilisateur qui pointaient vers
 * la page où il a agi sont marquées comme lues, et la cloche du bandeau est rafraîchie (revalidation de la mise en page).
 */
export async function solderNotifications(db: Db, idUtilisateur: number, liens: string[] = []): Promise<void> {
  let chemin: string | null = null;
  try { const r = (await headers()).get("referer"); if (r) chemin = new URL(r).pathname; } catch { /* sans référent */ }
  const cibles = [...new Set([...liens, ...(chemin ? [chemin] : [])])].filter((x) => x.startsWith("/"));
  if (cibles.length) await db.update(notifications).set({ lue: true }).where(and(eq(notifications.idUtilisateur, idUtilisateur), eq(notifications.lue, false), inArray(notifications.lien, cibles)));
  revalidatePath("/", "layout");
}

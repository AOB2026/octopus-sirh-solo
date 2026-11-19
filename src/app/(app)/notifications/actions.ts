"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { notifications } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { marquerLue, marquerToutesLues } from "@/lib/notifications-db";

export async function toutMarquerLu(): Promise<void> {
  const s = await exigerSession();
  await marquerToutesLues(await getDb(), s.idUtilisateur);
  revalidatePath("/", "layout");
}

/** Ouvrir une notification : elle est marquée comme lue, la cloche est mise à jour, puis on va vers la page concernée. */
export async function ouvrirNotification(id: number): Promise<void> {
  const s = await exigerSession(), db = await getDb();
  const [n] = await db.select().from(notifications).where(and(eq(notifications.id, id), eq(notifications.idUtilisateur, s.idUtilisateur)));
  await marquerLue(db, s.idUtilisateur, id);
  revalidatePath("/", "layout");
  const lien = n?.lien && n.lien.startsWith("/") && !n.lien.startsWith("//") ? n.lien : "/notifications";
  redirect(lien);
}

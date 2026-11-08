"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { marquerToutesLues } from "@/lib/notifications-db";

export async function toutMarquerLu(): Promise<void> {
  const s = await exigerSession();
  await marquerToutesLues(await getDb(), s.idUtilisateur);
  revalidatePath("/", "layout");
}

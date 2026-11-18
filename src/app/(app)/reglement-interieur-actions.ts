"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { prendreConnaissance } from "@/lib/reglement-interieur-db";

export async function prendreConnaissanceAction() {
  const s = await exigerSession();
  await prendreConnaissance(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  revalidatePath("/reglement-interieur");
}

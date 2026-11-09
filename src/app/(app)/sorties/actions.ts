"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { cocherTache } from "@/lib/offboarding-db";

export type Etat = { erreur?: string; ok?: string };

export async function basculerTache(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb();
  const r = await cocherTache(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number(f.get("id")), f.get("fait") === "1", (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/sorties"); revalidatePath(`/collaborateurs/${Number(f.get("idCollaborateur"))}`);
  return {};
}

"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { commenterEcart } from "@/lib/ecarts-paie-db";
import type { Etat } from "../../gta-actions";

export async function commenterEcartAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await commenterEcart(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role, email: s.email }, Number(f.get("periode")), Number(f.get("id")), String(f.get("texte") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/ecarts");
  return { ok: "Enregistré." };
}

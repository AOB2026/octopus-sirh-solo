"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { prendreConnaissance, signerReglement } from "@/lib/reglement-interieur-db";
import type { Etat } from "./gta-actions";

export async function prendreConnaissanceAction() {
  const s = await exigerSession();
  await prendreConnaissance(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
  revalidatePath("/reglement-interieur");
}

export async function signerReglementAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await signerReglement(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, f.get("signature"), f.get("lu") === "on");
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/reglement-interieur");
  return { ok: "Règlement intérieur signé : l'exemplaire signé est classé dans votre dossier (Documents)." };
}

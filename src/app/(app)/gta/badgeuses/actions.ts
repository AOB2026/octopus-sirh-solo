"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { creerBadgeuse } from "@/lib/badgeuses-db";
import type { Etat } from "../../gta-actions";

/** Ajout d'une badgeuse (lot 83). Les contrôles (droits, unicité, siège, 2 par site) sont dans la couche métier. */
export async function creerBadgeuseAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await creerBadgeuse(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, { nom: String(form.get("nom") ?? ""), etablissementId: Number(form.get("etablissementId")) || 0 });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/gta/badgeuses");
  return { ok: "Badgeuse ajoutée." };
}

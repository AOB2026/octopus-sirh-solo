"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { publierActualite } from "@/lib/volet-db";
import type { Etat } from "./gta-actions";

export async function publierActualiteAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), ref = (await getDateReference(db)).date;
  const r = await publierActualite(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role },
    { theme: String(f.get("theme") ?? ""), titre: String(f.get("titre") ?? ""), resume: String(f.get("resume") ?? ""), contenu: String(f.get("contenu") ?? ""), dateEvenement: String(f.get("dateEvenement") ?? "") || null }, ref);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/", "layout");
  return { ok: "Actualité publiée." };
}

"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { activerCoffre, synchroniserCoffre, synchroniserTous } from "@/lib/coffre-db";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
export async function activerAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await activerCoffre(await getDb(), acteur(s), String(f.get("email") ?? "") || undefined);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/coffre-fort");
  return { ok: `Invitation envoyée à ${r.email} (simulation).` };
}
export async function synchroniserAction(_: Etat): Promise<Etat> {
  const s = await exigerSession();
  if (s.idCollaborateur === null) return { erreur: "Compte sans dossier." };
  const n = await synchroniserCoffre(await getDb(), s.idCollaborateur);
  revalidatePath("/coffre-fort");
  return { ok: n ? `${n} document(s) déposé(s) dans votre coffre-fort.` : "Votre coffre-fort est déjà à jour." };
}
export async function deposerTousAction(_: Etat): Promise<Etat> {
  const s = await exigerSession();
  const r = await synchroniserTous(await getDb(), acteur(s));
  if (!r.ok) return { erreur: r.erreur };
  return { ok: `${r.deposes} document(s) déposé(s) dans ${r.coffres} coffre(s)-fort(s).` };
}

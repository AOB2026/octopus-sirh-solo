"use server";
import { getDb } from "@/db";
import { getSessionCompte } from "@/lib/session";
import { changerMotDePasse } from "@/lib/compte-db";

export type EtatCompte = { erreur?: string; ok?: string };

export async function changer(_: EtatCompte, form: FormData): Promise<EtatCompte> {
  const s = await getSessionCompte();
  if (!s) return { erreur: "Session expirée : reconnectez-vous." };
  const nouveau = String(form.get("nouveau") ?? "");
  if (nouveau !== String(form.get("confirmation") ?? "")) return { erreur: "La confirmation ne correspond pas au nouveau mot de passe." };
  const r = await changerMotDePasse(await getDb(), s.idUtilisateur, String(form.get("actuel") ?? ""), nouveau);
  return r.ok ? { ok: "Mot de passe modifié." } : { erreur: r.erreur };
}

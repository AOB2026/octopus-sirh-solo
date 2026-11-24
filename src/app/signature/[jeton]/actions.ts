"use server";
import { getDb } from "@/db";
import { signerContrat } from "@/lib/entree-db";

export async function signerAction(_: { ok?: string; erreur?: string }, f: FormData): Promise<{ ok?: string; erreur?: string }> {
  const r = await signerContrat(await getDb(), String(f.get("jeton") ?? ""), { image: String(f.get("signature") ?? ""), nom: String(f.get("nom") ?? "") }, f.get("accepte") === "on");
  return r.ok ? { ok: "Merci : votre contrat est signé et transmis au service RH, qui vous contactera pour préparer votre arrivée." } : { erreur: r.erreur };
}

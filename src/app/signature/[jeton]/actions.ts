"use server";
import { getDb } from "@/db";
import { signerContrat } from "@/lib/entree-db";

export async function signerAction(_: { ok?: string; erreur?: string }, f: FormData): Promise<{ ok?: string; erreur?: string }> {
  const r = await signerContrat(await getDb(), String(f.get("jeton") ?? ""), String(f.get("nom") ?? ""), f.get("accepte") === "on");
  return r.ok ? { ok: "Merci : votre contrat est signé. Le service RH vous contactera pour votre arrivée." } : { erreur: r.erreur };
}

"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { connexionCoffre, definirMotDePasse } from "@/lib/coffre-db";
import { fermerSessionCoffre, ouvrirSessionCoffre } from "@/lib/coffre-session";

type E = { erreur?: string };
export async function connexionCoffreAction(_: E, f: FormData): Promise<E> {
  const r = await connexionCoffre(await getDb(), String(f.get("email") ?? ""), String(f.get("motDePasse") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  await ouvrirSessionCoffre(r.idCompte);
  redirect("/coffre");
}
export async function activerCoffreAction(_: E, f: FormData): Promise<E> {
  const r = await definirMotDePasse(await getDb(), String(f.get("jeton") ?? ""), String(f.get("motDePasse") ?? ""), String(f.get("confirmation") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  await ouvrirSessionCoffre(r.idCompte);
  redirect("/coffre");
}
export async function deconnexionCoffreAction() { await fermerSessionCoffre(); redirect("/coffre"); }

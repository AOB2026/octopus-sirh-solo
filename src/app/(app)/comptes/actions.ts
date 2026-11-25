"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { basculerActivation, changerRole, creerCompteCollaborateur, debloquerCompte, reinitialiserMotDePasse } from "@/lib/compte-db";

export type EtatCompteAdmin = { erreur?: string; ok?: string; motDePasse?: string };

export async function reinitialiser(_: EtatCompteAdmin, form: FormData): Promise<EtatCompteAdmin> {
  const s = await exigerRole("RH_ADMIN");
  const r = await reinitialiserMotDePasse(await getDb(), s, Number(form.get("id")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/comptes");
  return { ok: `Mot de passe provisoire pour ${r.email} (affiché une seule fois) :`, motDePasse: r.motDePasse };
}

export async function debloquer(_: EtatCompteAdmin, form: FormData): Promise<EtatCompteAdmin> {
  const s = await exigerRole("RH_ADMIN");
  const r = await debloquerCompte(await getDb(), s, Number(form.get("id")));
  revalidatePath("/comptes");
  return r.ok ? { ok: "Compte débloqué." } : { erreur: r.erreur };
}

export async function activer(_: EtatCompteAdmin, form: FormData): Promise<EtatCompteAdmin> {
  const s = await exigerRole("RH_ADMIN");
  const actif = form.get("actif") === "1";
  const r = await basculerActivation(await getDb(), s, Number(form.get("id")), actif);
  revalidatePath("/comptes");
  return r.ok ? { ok: actif ? "Compte réactivé." : "Compte désactivé." } : { erreur: r.erreur };
}

export async function modifierRole(_: EtatCompteAdmin, form: FormData): Promise<EtatCompteAdmin> {
  const s = await exigerRole("RH_ADMIN");
  const r = await changerRole(await getDb(), s, Number(form.get("id")), String(form.get("role") ?? ""));
  revalidatePath("/comptes");
  return r.ok ? { ok: "Rôle modifié." } : { erreur: r.erreur };
}

export async function creerCompteAction(_: EtatCompteAdmin, form: FormData): Promise<EtatCompteAdmin> {
  const s = await exigerRole("RH_ADMIN");
  const r = await creerCompteCollaborateur(await getDb(), s, Number(form.get("id")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/comptes");
  return { ok: `Compte créé pour ${r.email}. Mot de passe provisoire (affiché une seule fois) :`, motDePasse: r.motDePasse };
}

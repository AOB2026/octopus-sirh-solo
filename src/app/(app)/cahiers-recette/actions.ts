"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { cloreCampagneRecette, creerCampagneRecette, noterCas } from "@/lib/recette-db";
import { casParCode } from "@/lib/cahiers-recette";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerRole>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
export async function creerCampagneAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await creerCampagneRecette(await getDb(), acteur(s), String(f.get("nom") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  redirect(`/cahiers-recette/${r.id}`);
}
export async function noterCasAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(f.get("campagne")), cas = String(f.get("cas") ?? ""), c = casParCode(cas);
  if (!c) return { erreur: "Cas de test inconnu." };
  const etapes = c.etapes.map((_, i) => ({ etape: i + 1, statut: String(f.get(`s${i + 1}`) ?? "NT"), commentaire: String(f.get(`c${i + 1}`) ?? "") }));
  const r = await noterCas(await getDb(), acteur(s), id, cas, etapes);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/cahiers-recette/${id}`);
  return { ok: `${cas} enregistré : ${r.reussies} OK, ${r.echecs} KO.` };
}
export async function cloreCampagneAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(f.get("campagne"));
  const r = await cloreCampagneRecette(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/cahiers-recette/${id}`);
  return { ok: "Campagne close : le procès-verbal est figé." };
}

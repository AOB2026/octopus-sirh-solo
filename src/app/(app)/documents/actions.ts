"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { enregistrerModele, genererCourriers, supprimerModele } from "@/lib/courriers-db";

export type Etat = { erreur?: string; ok?: string };
const texte = (f: FormData, k: string) => String(f.get(k) ?? "");
const acteur = (s: { idUtilisateur: number; idCollaborateur: number | null; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" }) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });

export async function sauverModele(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(f.get("id")) || undefined;
  const r = await enregistrerModele(await getDb(), acteur(s), { id, libelle: texte(f, "libelle"), objet: texte(f, "objet"), corps: texte(f, "corps") });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/documents", "layout");
  if (!id) redirect(`/documents/modeles/${r.id}`);
  return { ok: "Modèle enregistré." };
}

export async function retirerModele(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await supprimerModele(await getDb(), acteur(s), Number(f.get("id")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/documents", "layout");
  redirect("/documents/modeles");
}

export async function produireCourriers(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const ref = (await getDateReference(db)).date;
  const ids = f.getAll("ids").map(Number);
  const r = await genererCourriers(db, acteur(s), Number(f.get("modele")), ids, { date_evenement: texte(f, "date_evenement"), lieu: texte(f, "lieu"), precision: texte(f, "precision") }, ref);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/documents", "layout");
  return { ok: `${r.crees} courrier${r.crees > 1 ? "s" : ""} généré${r.crees > 1 ? "s" : ""} et archivé${r.crees > 1 ? "s" : ""} dans les dossiers.` };
}

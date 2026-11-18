"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession, type Session } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { annulerTraitement, appliquerMasse, lireXlsxMasse, previsualiserMasse, MODES_EDITABLES, type Changement, type ModeSaisie, type Previsualisation } from "@/lib/gta-masse-db";
import type { Etat } from "./gta-actions";

/** Actions de la saisie en masse GTA (lot 39) : prévisualisation, application (identifiant de traitement), annulation, import XLSX. */
const acteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const modeOk = (m: string): m is ModeSaisie => (MODES_EDITABLES as string[]).includes(m);

export async function previsualiserMasseAction(mode: string, code: string, changements: Changement[]): Promise<{ erreur?: string; previsu?: Previsualisation }> {
  const s = await exigerSession(), db = await getDb();
  if (!modeOk(mode) || !Array.isArray(changements)) return { erreur: "Saisie invalide." };
  const r = await previsualiserMasse(db, acteur(s), mode, String(code), changements, (await getDateReference(db)).date);
  return r.ok ? { previsu: r.previsu } : { erreur: r.erreur };
}

export async function appliquerMasseAction(mode: string, code: string, changements: Changement[], commentaire: string, description: string): Promise<{ erreur?: string; ok?: string }> {
  const s = await exigerSession(), db = await getDb();
  if (!modeOk(mode) || !Array.isArray(changements)) return { erreur: "Saisie invalide." };
  const r = await appliquerMasse(db, acteur(s), mode, String(code), changements, String(commentaire ?? ""), String(description ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/gta/saisie-masse"); revalidatePath("/gta"); revalidatePath("/gta/journee");
  return { ok: `Traitement ${r.id} appliqué : ${r.appliques} cellule(s) enregistrée(s), recalcul effectué${r.erreurs.length ? ` ; ${r.erreurs.length} cellule(s) écartée(s) : ${r.erreurs.slice(0, 3).join(" ")}` : ""}.` };
}

export async function annulerTraitementAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await annulerTraitement(await getDb(), acteur(s), String(form.get("id") ?? ""), String(form.get("motif") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/gta/saisie-masse"); revalidatePath("/gta");
  return { ok: `Traitement annulé : ${r.lignes} cellule(s) rétablie(s).` };
}

export async function importerXlsxMasseAction(form: FormData): Promise<{ erreurs: string[]; changements: Changement[] }> {
  await exigerSession();
  const f = form.get("fichier");
  if (!(f instanceof File) || !f.size) return { erreurs: ["Choisissez un fichier XLSX."], changements: [] };
  if (f.size > 2_000_000) return { erreurs: ["Fichier trop volumineux (2 Mo au plus)."], changements: [] };
  return lireXlsxMasse(await f.arrayBuffer());
}

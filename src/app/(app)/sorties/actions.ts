"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { cocherTache } from "@/lib/offboarding-db";
import { declarerSortie } from "@/lib/pilotage-db";

export type Etat = { erreur?: string; ok?: string };

export async function basculerTache(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb();
  const r = await cocherTache(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number(f.get("id")), f.get("fait") === "1", (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/sorties"); revalidatePath(`/sorties/${Number(f.get("idCollaborateur"))}`); revalidatePath(`/collaborateurs/${Number(f.get("idCollaborateur"))}`);
  return {};
}

/** Lot 70 : ajout d'une sortie depuis le module Sorties (motif → démarche, délais et checklist). */
export async function ajouterSortieAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const id = Number(f.get("idCollaborateur"));
  if (!id) return { erreur: "Choisissez le collaborateur qui quitte l'entreprise." };
  const r = await declarerSortie(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id, String(f.get("dateSortie") ?? ""), String(f.get("motif") ?? ""), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/sorties"); revalidatePath(`/collaborateurs/${id}`);
  return { ok: `Sortie enregistrée : la checklist de départ est créée. /sorties/${id}` };
}

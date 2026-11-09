"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { annulerSortie, declarerSortie } from "@/lib/pilotage-db";

export type Etat = { erreur?: string; ok?: string };
const rafraichir = (id: number) => { revalidatePath("/pilotage"); revalidatePath("/effectifs"); revalidatePath(`/collaborateurs/${id}`); };

export async function sortie(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb(); const id = Number(f.get("id"));
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  if (f.get("action") === "annuler") {
    const r = await annulerSortie(db, a, id);
    if (!r.ok) return { erreur: r.erreur };
    rafraichir(id); return { ok: "Sortie annulée." };
  }
  const ref = (await getDateReference(db)).date;
  const r = await declarerSortie(db, a, id, String(f.get("dateSortie") ?? ""), String(f.get("motif") ?? ""), ref);
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(id); return { ok: "Sortie enregistrée." };
}

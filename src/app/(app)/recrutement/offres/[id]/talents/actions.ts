"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { diffuserOffre } from "@/lib/ia-talents-db";
import { SITES, type Site } from "@/lib/ia-talents";
import type { Etat } from "../../../../gta-actions";

export async function diffuserAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(f.get("id")), site = String(f.get("site") ?? "");
  const r = await diffuserOffre(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id, site);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/recrutement/offres/${id}/talents`);
  return { ok: `Offre transmise à ${SITES[site as Site]} (simulation) : référence ${r.reference}.` };
}

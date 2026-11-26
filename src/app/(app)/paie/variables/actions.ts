"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { saisirVariables, TYPES_SAISIE, type TypeSaisie } from "@/lib/paie-saisie-db";
import type { Etat } from "../../gta-actions";

export async function saisirVariablesAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const idPeriode = Number(f.get("periode"));
  const ids = f.getAll("ids").map(Number).filter((x) => x > 0);
  const valeur = Number(String(f.get("valeur") ?? "").replace(",", ".").replace(/\s/g, ""));
  const type = String(f.get("type") ?? "");
  const r = await saisirVariables(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, idPeriode, ids, { type, libelle: String(f.get("libelle") ?? ""), valeur });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/variables");
  const lib = Object.hasOwn(TYPES_SAISIE, type) ? TYPES_SAISIE[type as TypeSaisie].libelle : type;
  return { ok: `${lib} enregistré(e) pour ${r.n} salarié(s). Les bulletins concernés sont à revérifier.` };
}

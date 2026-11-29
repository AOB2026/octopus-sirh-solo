"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { annulerDeclaration, declarer, traiterDeclaration } from "@/lib/declarations-db";
import { estTypeDecl, TYPES_DECL } from "@/lib/declarations";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });

export async function declarerAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const type = String(f.get("type") ?? "");
  if (!estTypeDecl(type)) return { erreur: "Type de déclaration inconnu." };
  const d: Record<string, string> = {};
  for (const c of TYPES_DECL[type].champs) d[c.cle] = String(f.get(c.cle) ?? "");
  const fichier = f.get("justificatif");
  const j = fichier instanceof File && fichier.size > 0 ? { nom: fichier.name, contenu: Buffer.from(await fichier.arrayBuffer()) } : null;
  const r = await declarer(db, acteur(s), type, d, j, (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/demandes/declarations"); revalidatePath("/demandes");
  return { ok: "Déclaration envoyée. Votre dossier sera mis à jour après validation par la RH." };
}
export async function traiterDeclarationAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const decision = f.get("decision") === "refusee" ? "refusee" : "appliquee";
  const r = await traiterDeclaration(db, acteur(s), Number(f.get("id")), decision, String(f.get("motif") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/demandes/declarations"); revalidatePath("/demandes"); revalidatePath("/", "layout");
  await solderNotifications(await getDb(), s.idUtilisateur); return { ok: decision === "appliquee" ? "Déclaration validée : dossier mis à jour." : "Déclaration refusée." };
}
export async function annulerDeclarationAction(id: number) {
  const s = await exigerSession();
  await annulerDeclaration(await getDb(), acteur(s), id);
  revalidatePath("/demandes/declarations"); revalidatePath("/demandes");
}

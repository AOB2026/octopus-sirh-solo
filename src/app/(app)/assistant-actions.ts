"use server";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { repondre, transmettreRh, type Reponse } from "@/lib/assistant-db";

/** Assistant RH (lot 42) : chaque réponse est calculée pour le seul salarié connecté. */
export async function demanderAssistantAction(question: string): Promise<Reponse> {
  const s = await exigerSession(), db = await getDb();
  return repondre(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, String(question ?? ""), (await getDateReference(db)).date);
}
export async function transmettreRhAction(question: string): Promise<{ ok?: string; erreur?: string }> {
  const s = await exigerSession();
  const r = await transmettreRh(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, String(question ?? ""));
  return r.ok ? { ok: "Question transmise à la RH : vous retrouverez sa réponse dans « Mes démarches RH »." } : { erreur: r.erreur };
}

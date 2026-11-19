"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { solderNotifications } from "@/lib/solder-notifications";
import { SECTIONS } from "@/lib/entretien";
import { ajouterTranscription, consentir, demanderArret, demarrerCaptation, enregistrerFormulaire, finaliserEntretien, leverArret, prendreConnaissance, proposerEnregistrement, suspendreCaptation, terminerEntretien } from "@/lib/entretien-db";
import type { Etat } from "../../../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
async function apres(idUtilisateur: number, id: number) { revalidatePath(`/rendez-vous/${id}/entretien`); revalidatePath(`/rendez-vous/${id}`); await solderNotifications(await getDb(), idUtilisateur, [`/rendez-vous/${id}/entretien`]); }
async function faire(f: FormData, op: (db: Awaited<ReturnType<typeof getDb>>, a: ReturnType<typeof acteur>, id: number) => Promise<{ ok: boolean; erreur?: string }>, ok: string): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await op(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: (r as { erreur: string }).erreur };
  await apres(s.idUtilisateur, id); return { ok };
}

export const proposerAction = async (_: Etat, f: FormData) => faire(f, proposerEnregistrement, "Demande envoyée : chaque participant doit donner son accord.");
export const accepterAction = async (_: Etat, f: FormData) => faire(f, (db, a, id) => consentir(db, a, id, "accepte"), "Accord enregistré.");
export const refuserAction = async (_: Etat, f: FormData) => faire(f, (db, a, id) => consentir(db, a, id, "refuse"), "Refus enregistré : l'entretien aura lieu sans captation.");
export const arretAction = async (_: Etat, f: FormData) => faire(f, demanderArret, "Captation arrêtée. L'entretien continue.");
export const leverArretAction = async (_: Etat, f: FormData) => faire(f, leverArret, "Demande levée : l'organisateur peut reprendre la captation.");
export const terminerAction = async (_: Etat, f: FormData) => faire(f, terminerEntretien, "Entretien terminé : complétez le compte-rendu.");
export const finaliserAction = async (_: Etat, f: FormData) => faire(f, finaliserEntretien, "Compte-rendu envoyé pour prise de connaissance.");
export const lireAction = async (_: Etat, f: FormData) => faire(f, (db, a, id) => prendreConnaissance(db, a, id, String(f.get("commentaire") ?? "")), "Prise de connaissance enregistrée.");
export const notesAction = async (_: Etat, f: FormData) => faire(f, (db, a, id) => ajouterTranscription(db, a, id, String(f.get("texte") ?? "")), "Texte ajouté à la transcription.");
export const formulaireAction = async (_: Etat, f: FormData) => faire(f, (db, a, id) => enregistrerFormulaire(db, a, id, Object.fromEntries(SECTIONS.map((x) => [x.cle, String(f.get(x.cle) ?? "")]))), "Compte-rendu enregistré.");

/** Appels directs depuis le composant de captation (pas de formulaire). */
export async function captationAction(id: number, etat: "demarrer" | "suspendre"): Promise<{ ok: boolean; erreur?: string }> {
  const s = await exigerSession(), db = await getDb();
  const r = etat === "demarrer" ? await demarrerCaptation(db, acteur(s), id) : await suspendreCaptation(db, acteur(s), id);
  revalidatePath(`/rendez-vous/${id}/entretien`);
  return r.ok ? { ok: true } : { ok: false, erreur: r.erreur };
}
export async function texteAction(id: number, texte: string): Promise<{ ok: boolean; erreur?: string }> {
  const s = await exigerSession();
  const r = await ajouterTranscription(await getDb(), acteur(s), id, texte);
  return r.ok ? { ok: true } : { ok: false, erreur: r.erreur };
}

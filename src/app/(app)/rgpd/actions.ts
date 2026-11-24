"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { relancerNonSignataires, signerCharte } from "@/lib/rgpd-db";
import { creerDemandeAdmin } from "@/lib/demandes-admin-db";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
export async function signerCharteAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await signerCharte(await getDb(), acteur(s), { image: String(f.get("signature") ?? ""), nom: String(f.get("nom") ?? "") }, f.get("lu") === "on");
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/rgpd");
  return { ok: "Charte signée : le PDF signé est classé dans votre dossier (Documents)." };
}
export async function exercerDroitAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const droit = String(f.get("droit") ?? ""), detail = String(f.get("detail") ?? "").trim();
  const DROITS: Record<string, string> = { acces: "Droit d'accès", rectification: "Droit de rectification", effacement: "Droit à l'effacement", limitation: "Droit à la limitation", opposition: "Droit d'opposition", portabilite: "Droit à la portabilité" };
  if (!DROITS[droit]) return { erreur: "Choisissez le droit que vous souhaitez exercer." };
  const r = await creerDemandeAdmin(await getDb(), acteur(s), { type: "rgpd", commentaire: `[RGPD] ${DROITS[droit]}${detail ? ` : ${detail}` : ""}` });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/demandes");
  return { ok: "Demande transmise à la RH et au DPO. Réponse sous un mois (article 12 du RGPD). Suivi dans « Démarches RH »." };
}
export async function relancerAction(_: Etat): Promise<Etat> {
  const s = await exigerSession();
  const r = await relancerNonSignataires(await getDb(), acteur(s));
  if (!r.ok) return { erreur: r.erreur };
  return { ok: `${r.n} personne(s) relancée(s).` };
}

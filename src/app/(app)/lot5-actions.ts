"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole, type Session } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { enregistrerVisite } from "@/lib/visites-db";
import { soumettreParSubstitution } from "@/lib/gta-db";
import type { Etat } from "./gta-actions";

const acteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });

export async function saisirVisite(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const r = await enregistrerVisite(db, acteur(s), Number(form.get("idCollaborateur")), String(form.get("date") ?? ""), String(form.get("type") ?? ""), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/visites");
  return { ok: "Visite enregistrée." };
}

export async function substituer(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const fichier = form.get("justificatif");
  const r = await soumettreParSubstitution(await getDb(), acteur(s), {
    sousType: String(form.get("sousType") ?? ""), justificatif: fichier && typeof fichier === "object" && fichier.size > 0 ? { nom: fichier.name, contenu: Buffer.from(await fichier.arrayBuffer()) } : null,
    idCollaborateur: Number(form.get("idCollaborateur")), type: String(form.get("type") ?? ""),
    dateDebut: String(form.get("dateDebut") ?? ""), dateFin: String(form.get("dateFin") ?? ""), commentaire: String(form.get("commentaire") ?? "").slice(0, 500),
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/equipe"); revalidatePath("/absences");
  return { ok: `Demande saisie pour le collaborateur : ${r.jours} jour${r.jours > 1 ? "s" : ""} ouvré${r.jours > 1 ? "s" : ""}. Elle est portée par la mention « saisie par substitution » et attend la validation du manager.` };
}

"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession, exigerRole } from "@/lib/session";
import { soumettreDemande, annulerDemande, deciderDemande } from "@/lib/gta-db";
import { setDateReference } from "@/lib/parametres";
import { lireDate } from "@/lib/import-csv";
import { JUSTIFICATIF_REQUIS } from "@/lib/gta";

export type Etat = { erreur?: string; ok?: string };

export async function soumettre(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession();
  if (s.idCollaborateur === null) return { erreur: "Votre compte n'est lié à aucun collaborateur." };
  const db = await getDb();
  const type = String(form.get("type") ?? "");
  const fichier = form.get("justificatif");
  const justificatif = fichier && typeof fichier === "object" && fichier.size > 0 ? { nom: fichier.name, contenu: Buffer.from(await fichier.arrayBuffer()) } : null;
  if (JUSTIFICATIF_REQUIS.includes(type) && !justificatif) return { erreur: "Joignez la pièce justificative (arrêt de travail, acte, attestation…)." };
  const r = await soumettreDemande(db, {
    idCollaborateur: s.idCollaborateur, // toujours la personne connectée, jamais une valeur du formulaire
    type, sousType: String(form.get("sousType") ?? ""), justificatif, dateDebut: String(form.get("dateDebut") ?? ""), dateFin: String(form.get("dateFin") ?? ""),
    commentaire: String(form.get("commentaire") ?? "").slice(0, 500), idUtilisateur: s.idUtilisateur,
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/absences"); revalidatePath("/equipe");
  return { ok: `Demande envoyée : ${r.jours} jour${r.jours > 1 ? "s" : ""} ouvré${r.jours > 1 ? "s" : ""}. Elle doit maintenant être validée par votre manager.` };
}

export async function annuler(form: FormData): Promise<void> {
  const s = await exigerSession();
  if (s.idCollaborateur === null) return;
  const db = await getDb();
  await annulerDemande(db, Number(form.get("id")), s.idCollaborateur, s.idUtilisateur);
  revalidatePath("/absences"); revalidatePath("/equipe");
}

export async function decider(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("MANAGER", "RH_ADMIN");
  const decision = form.get("decision") === "refusee" ? "refusee" : "validee";
  const db = await getDb();
  const r = await deciderDemande(db, Number(form.get("id")), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, decision, String(form.get("motif") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/equipe"); revalidatePath("/absences");
  await solderNotifications(await getDb(), s.idUtilisateur); return { ok: decision === "validee" ? "Demande validée." : "Demande refusée." };
}

export async function changerDateReference(_: Etat, form: FormData): Promise<Etat> {
  await exigerRole("RH_ADMIN");
  const db = await getDb();
  const brut = String(form.get("date") ?? "").trim();
  if (form.get("action") === "reinitialiser" || brut === "") {
    await setDateReference(db, null);
    revalidatePath("/", "layout");
    return { ok: "La date du jour est de nouveau utilisée." };
  }
  const iso = lireDate(brut);
  if (!iso) return { erreur: "Date invalide." };
  await setDateReference(db, iso);
  revalidatePath("/", "layout");
  return { ok: "Date de référence enregistrée." };
}

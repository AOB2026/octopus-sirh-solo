"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession, exigerRole, type Session } from "@/lib/session";
import { getDateReference, setEntreprise } from "@/lib/parametres";
import { marquerAlerte, deposerDocument, genererDocument, supprimerDocument, TAILLE_MAX_OCTETS } from "@/lib/adp-db";
import type { Etat } from "./gta-actions";

const acteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });

export async function suivreAlerte(form: FormData): Promise<void> {
  const s = await exigerSession();
  const statut = String(form.get("statut"));
  if (statut !== "traitee" && statut !== "ignoree" && statut !== "rouverte") return;
  const db = await getDb();
  await marquerAlerte(db, acteur(s), String(form.get("cle") ?? ""), statut, (await getDateReference(db)).date);
  revalidatePath("/alertes"); revalidatePath("/accueil");
}

export async function deposer(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(); // RH ou manager de la personne : les droits sont vérifiés dans deposerDocument
  const fichier = form.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { erreur: "Choisissez un fichier." };
  if (fichier.size > TAILLE_MAX_OCTETS) return { erreur: "Le fichier dépasse 5 Mo." };
  const id = Number(form.get("idCollaborateur"));
  const r = await deposerDocument(await getDb(), acteur(s), {
    idCollaborateur: id, categorie: String(form.get("categorie") ?? ""), nomFichier: fichier.name, contenu: Buffer.from(await fichier.arrayBuffer()), dateDocument: String(form.get("dateDocument") ?? "") || null,
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/collaborateurs/${id}`);
  return { ok: "Document ajouté au dossier." };
}

export async function generer(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idCollaborateur"));
  const db = await getDb();
  const r = await genererDocument(db, acteur(s), id, String(form.get("type") ?? ""), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/collaborateurs/${id}`);
  return { ok: "Document généré et archivé dans le dossier." };
}

export async function supprimer(form: FormData): Promise<void> {
  const s = await exigerRole("RH_ADMIN");
  await supprimerDocument(await getDb(), acteur(s), Number(form.get("id")));
  revalidatePath(`/collaborateurs/${Number(form.get("idCollaborateur"))}`);
}

export async function changerEntreprise(_: Etat, form: FormData): Promise<Etat> {
  await exigerRole("RH_ADMIN");
  const v = (k: string) => String(form.get(k) ?? "");
  await setEntreprise(await getDb(), { nom: v("nom"), adresse: v("adresse"), signataire: v("signataire"), fonctionSignataire: v("fonctionSignataire") });
  revalidatePath("/reglages");
  return { ok: "Identité de l'entreprise enregistrée." };
}

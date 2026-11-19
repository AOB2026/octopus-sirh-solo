"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession, exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import {
  annulerInscription, basculerHabilitation, creerFormation, creerHabilitation, creerSession, demanderInscription, deciderManager, deciderRH,
  enregistrerObtention, modifierFormation, type Acteur, type SaisieFormation,
} from "@/lib/formation-db";

export type Etat = { erreur?: string; ok?: string };
const acteur = (s: { idUtilisateur: number; idCollaborateur: number | null; role: Acteur["role"] }): Acteur => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const nombre = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(",", ".").trim());
const texte = (f: FormData, k: string) => String(f.get(k) ?? "");

function saisie(f: FormData): SaisieFormation {
  const domaineLibre = texte(f, "domaineLibre").trim();
  return { intitule: texte(f, "intitule"), objectifs: texte(f, "objectifs"), dureeHeures: nombre(f.get("dureeHeures")), coutUnitaire: nombre(f.get("coutUnitaire") || "0"), organisme: texte(f, "organisme"), typeFormation: texte(f, "typeFormation"), domaine: domaineLibre || texte(f, "domaine"), statut: texte(f, "statut") || "Planifiée" };
}

export async function ajouterFormation(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await creerFormation(await getDb(), acteur(s), saisie(f));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/formation");
  redirect(`/formation/${r.id}`);
}

export async function majFormation(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(f.get("id"));
  const r = await modifierFormation(await getDb(), acteur(s), id, saisie(f));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/formation/${id}`); revalidatePath("/formation");
  return { ok: "Formation enregistrée." };
}

export async function ajouterSession(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(f.get("idFormation"));
  const r = await creerSession(await getDb(), acteur(s), { idFormation: id, dateDebut: texte(f, "dateDebut"), dateFin: texte(f, "dateFin") || texte(f, "dateDebut"), lieu: texte(f, "lieu"), places: Math.trunc(nombre(f.get("places"))) });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/formation/${id}`); revalidatePath("/formation");
  return { ok: "Session ajoutée." };
}

export async function inscrire(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const cible = f.get("idCollaborateur") ? Number(f.get("idCollaborateur")) : s.idCollaborateur;
  if (cible === null || !Number.isFinite(cible)) return { erreur: "Votre compte n'est lié à aucun collaborateur." };
  const r = await demanderInscription(db, acteur(s), { idSession: Number(f.get("idSession")), idCollaborateur: cible }, ref);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/formation", "layout");
  return { ok: r.statut === "confirmee" ? "Inscription confirmée." : r.statut === "validee_manager" ? "Demande transmise aux RH pour confirmation." : "Demande envoyée au manager pour validation." };
}

export async function decider(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb(); const id = Number(f.get("id")); const refus = f.get("decision") === "refuser";
  const r = f.get("etape") === "rh"
    ? await deciderRH(db, acteur(s), id, refus ? "refuser" : "confirmer", texte(f, "motif"))
    : await deciderManager(db, acteur(s), id, refus ? "refuser" : "valider", texte(f, "motif"));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/formation", "layout");
  await solderNotifications(await getDb(), s.idUtilisateur); return { ok: refus ? "Demande refusée." : f.get("etape") === "rh" ? "Inscription confirmée." : "Demande validée : transmise aux RH." };
}

export async function annuler(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb();
  const r = await annulerInscription(db, acteur(s), Number(f.get("id")), texte(f, "motif"), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/formation", "layout");
  return { ok: "Inscription annulée." };
}

export async function ajouterHabilitation(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await creerHabilitation(await getDb(), acteur(s), { nom: texte(f, "nom"), dureeValiditeMois: Math.trunc(nombre(f.get("duree"))), services: texte(f, "services"), postes: texte(f, "postes") });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/formation/habilitations");
  return { ok: "Habilitation créée." };
}

export async function activerHabilitation(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await basculerHabilitation(await getDb(), acteur(s), Number(f.get("id")), f.get("actif") === "1");
  revalidatePath("/formation/habilitations");
  return r.ok ? { ok: "Habilitation mise à jour." } : { erreur: r.erreur };
}

export async function saisirObtention(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb();
  const r = await enregistrerObtention(db, acteur(s), { idHabilitation: Number(f.get("idHabilitation")), idCollaborateur: Number(f.get("idCollaborateur")), dateObtention: texte(f, "date") }, (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/formation/habilitations", "layout"); revalidatePath("/accueil");
  return { ok: "Enregistré." };
}

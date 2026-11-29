"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession, exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import type { Etape } from "@/lib/recrutement";
import {
  ajouterCandidat, ajouterNote, basculerTache, changerStatutOffre, cloturerEntretien, creerOffre, deplacerCandidat, modifierCandidat, modifierOffre, planifierEntretien,
  type Acteur, type SaisieOffre,
} from "@/lib/recrutement-db";

export type Etat = { erreur?: string; ok?: string };
const acteur = (s: { idUtilisateur: number; idCollaborateur: number | null; role: Acteur["role"] }): Acteur => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const texte = (f: FormData, k: string) => String(f.get(k) ?? "");
const rafraichir = () => { revalidatePath("/recrutement", "layout"); revalidatePath("/accueil"); };

function saisieOffre(f: FormData): SaisieOffre {
  const m = Number(texte(f, "idManager"));
  return { intitule: texte(f, "intitule"), codeService: texte(f, "codeService"), idManager: Number.isFinite(m) && m > 0 ? m : null, typeContrat: texte(f, "typeContrat"), nbPostes: Math.trunc(Number(texte(f, "nbPostes") || "1")), description: texte(f, "description"), competences: texte(f, "competences"), idPoste: Number(texte(f, "idPoste")) || null,
    localisation: texte(f, "localisation"), salaireMin: Number(texte(f, "salaireMin").replace(/\s/g, "")) || null, salaireMax: Number(texte(f, "salaireMax").replace(/\s/g, "")) || null };
}

export async function ajouterOffre(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await creerOffre(await getDb(), acteur(s), saisieOffre(f));
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); redirect(`/recrutement/offres/${r.id}`);
}

export async function majOffre(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await modifierOffre(await getDb(), acteur(s), Number(f.get("id")), saisieOffre(f));
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Offre enregistrée." };
}

export async function statutOffre(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const r = await changerStatutOffre(db, acteur(s), Number(f.get("id")), f.get("vers") === "Annulée" ? "Annulée" : "Publiée", (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: f.get("vers") === "Annulée" ? "Offre annulée." : "Offre publiée." };
}

export async function nouveauCandidat(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await ajouterCandidat(await getDb(), acteur(s), { idOffre: Number(f.get("idOffre")), prenom: texte(f, "prenom"), nom: texte(f, "nom"), email: texte(f, "email"), telephone: texte(f, "telephone"), source: texte(f, "source"), cvUrl: texte(f, "cvUrl"), competences: texte(f, "competences") });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); redirect(`/recrutement/candidats/${r.id}`);
}

export async function majCandidat(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await modifierCandidat(await getDb(), acteur(s), Number(f.get("id")), { email: texte(f, "email"), telephone: texte(f, "telephone"), cvUrl: texte(f, "cvUrl"), competences: texte(f, "competences"), source: texte(f, "source") });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Fiche enregistrée." };
}

export async function deplacer(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb();
  const r = await deplacerCandidat(db, acteur(s), Number(f.get("id")), texte(f, "vers") as Etape, (await getDateReference(db)).date, { motif: texte(f, "motif"), dateIntegration: texte(f, "dateIntegration") });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Dossier mis à jour." };
}

export async function noter(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await ajouterNote(await getDb(), acteur(s), Number(f.get("id")), texte(f, "texte"));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/recrutement", "layout"); return { ok: "Note ajoutée." };
}

export async function planifier(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb();
  const r = await planifierEntretien(db, acteur(s), { idCandidat: Number(f.get("id")), idInterviewer: Number(f.get("idInterviewer")), dateEntretien: texte(f, "date"), heure: texte(f, "heure"), lieu: texte(f, "lieu") }, (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Entretien planifié." };
}

export async function clore(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await cloturerEntretien(await getDb(), acteur(s), Number(f.get("id")), f.get("statut") === "annule" ? "annule" : "realise");
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Entretien mis à jour." };
}

export async function tache(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb();
  const r = await basculerTache(db, acteur(s), Number(f.get("id")), f.get("fait") === "1", (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/recrutement", "layout"); return {};
}

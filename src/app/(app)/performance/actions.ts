"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession, exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { SECTIONS } from "@/lib/performance";
import {
  cloturerCampagne, creerCampagne, creerObjectif, definirPotentiel, majObjectif, ouvrirCampagne, rouvrirEntretien, saisirEntretien, signerEntretien, type Acteur,
} from "@/lib/performance-db";

export type Etat = { erreur?: string; ok?: string };
const acteur = (s: { idUtilisateur: number; idCollaborateur: number | null; role: Acteur["role"] }): Acteur => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const texte = (f: FormData, k: string) => String(f.get(k) ?? "");
const rafraichir = () => { revalidatePath("/performance", "layout"); revalidatePath("/accueil"); };

export async function ajouterCampagne(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await creerCampagne(await getDb(), acteur(s), { intitule: texte(f, "intitule"), typeEntretien: texte(f, "typeEntretien"), annee: Math.trunc(Number(texte(f, "annee"))), dateDebut: texte(f, "dateDebut"), dateFin: texte(f, "dateFin"), services: texte(f, "services") });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); redirect(`/performance/campagnes/${r.id}`);
}

export async function changerCampagne(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb(); const id = Number(f.get("id"));
  if (f.get("action") === "ouvrir") {
    const r = await ouvrirCampagne(db, acteur(s), id);
    if (!r.ok) return { erreur: r.erreur };
    rafraichir(); return { ok: `Campagne ouverte : ${r.crees} entretien${r.crees > 1 ? "s" : ""} créé${r.crees > 1 ? "s" : ""}${r.sansManager ? ` (${r.sansManager} personne${r.sansManager > 1 ? "s" : ""} sans manager ignorée${r.sansManager > 1 ? "s" : ""})` : ""}.` };
  }
  const r = await cloturerCampagne(db, acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Campagne clôturée." };
}

export async function enregistrerEntretien(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const d: Record<string, string | number | null> = { dateEntretien: texte(f, "dateEntretien"), noteGlobale: texte(f, "noteGlobale") ? Number(texte(f, "noteGlobale")) : null };
  for (const sec of SECTIONS) d[sec.cle] = texte(f, sec.cle);
  const soumettre = f.get("action") === "soumettre";
  const r = await saisirEntretien(db, acteur(s), Number(f.get("id")), d as never, soumettre, ref);
  if (!r.ok) return { erreur: r.erreur };
  await solderNotifications(await getDb(), s.idUtilisateur); rafraichir(); return { ok: soumettre ? "Entretien soumis : le collaborateur peut maintenant le signer." : "Brouillon enregistré." };
}

export async function signer(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await signerEntretien(await getDb(), acteur(s), Number(f.get("id")), texte(f, "commentaire"));
  if (!r.ok) return { erreur: r.erreur };
  await solderNotifications(await getDb(), s.idUtilisateur); rafraichir(); return { ok: "Entretien signé. Merci !" };
}

export async function rouvrir(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await rouvrirEntretien(await getDb(), acteur(s), Number(f.get("id")), texte(f, "motif"));
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Entretien rouvert." };
}

export async function ajouterObjectif(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const db = await getDb(); const ref = (await getDateReference(db)).date;
  const r = await creerObjectif(db, acteur(s), { idCollaborateur: Number(f.get("idCollaborateur")), intitule: texte(f, "intitule"), description: texte(f, "description"), echeance: texte(f, "echeance"), idEntretien: f.get("idEntretien") ? Number(f.get("idEntretien")) : null }, ref);
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Objectif ajouté." };
}

export async function avancerObjectif(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await majObjectif(await getDb(), acteur(s), Number(f.get("id")), { avancement: Math.trunc(Number(texte(f, "avancement"))), statut: texte(f, "statut") });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Objectif mis à jour." };
}

export async function fixerPotentiel(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await definirPotentiel(await getDb(), acteur(s), Number(f.get("id")), Number(texte(f, "niveau")));
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Potentiel enregistré." };
}

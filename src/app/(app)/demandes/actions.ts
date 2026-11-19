"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession, exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { annulerDemandeAdmin, creerDemandeAdmin, traiterDemandeAdmin } from "@/lib/demandes-admin-db";

export type Etat = { erreur?: string; ok?: string };
const texte = (f: FormData, k: string) => String(f.get(k) ?? "");
const acteur = (s: { idUtilisateur: number; idCollaborateur: number | null; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" }) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const rafraichir = () => { revalidatePath("/demandes"); revalidatePath("/accueil"); revalidatePath("/notifications"); };

export async function deposerDemande(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await creerDemandeAdmin(await getDb(), acteur(s), { type: texte(f, "type"), commentaire: texte(f, "commentaire") });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Votre demande a été transmise aux RH." };
}

export async function annulerDemande(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await annulerDemandeAdmin(await getDb(), acteur(s), Number(f.get("id")));
  if (!r.ok) return { erreur: r.erreur };
  rafraichir(); return { ok: "Demande annulée." };
}

export async function traiterDemande(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const r = await traiterDemandeAdmin(db, acteur(s), Number(f.get("id")), texte(f, "decision"), texte(f, "reponse"), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  await solderNotifications(await getDb(), s.idUtilisateur); rafraichir(); return { ok: "Demande traitée." };
}

"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { solderNotifications } from "@/lib/solder-notifications";
import { annulerRdv, choisirCreneau, creerRdv, modifierRdv, reporterRdv, validerRdv } from "@/lib/rdv-db";
import { depuisHeureParis } from "@/lib/rdv";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const creneauxDe = (f: FormData) => [...f.getAll("creneau"), ...f.getAll("creneauLibre")].map((x) => depuisHeureParis(String(x))).filter((d): d is Date => d !== null);
async function apres(s: Awaited<ReturnType<typeof exigerSession>>, id: number) { revalidatePath(`/rendez-vous/${id}`); revalidatePath("/rendez-vous"); revalidatePath("/calendrier"); await solderNotifications(await getDb(), s.idUtilisateur, [`/rendez-vous/${id}`]); }

export async function creerRdvAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await creerRdv(db, acteur(s), { titre: txt(f, "titre"), type: txt(f, "type"), modalite: txt(f, "modalite"), lieu: txt(f, "lieu"), lienVisio: txt(f, "lienVisio"), dureeMin: Number(txt(f, "duree")), mode: txt(f, "mode"), message: txt(f, "message"),
    participants: f.getAll("participants").map(Number).filter(Number.isInteger), creneaux: creneauxDe(f),
    liens: f.getAll("lienUrl").map((u, i) => ({ url: String(u), libelle: String(f.getAll("lienLibelle")[i] ?? "") })),
    fichiers: await Promise.all(f.getAll("fichiers").filter((x): x is File => typeof x === "object" && x.size > 0).map(async (x) => ({ nom: x.name, contenu: Buffer.from(await x.arrayBuffer()) }))) });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/rendez-vous"); redirect(`/rendez-vous/${r.id}`);
}
export async function choisirAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const c = txt(f, "idCreneau");
  const r = await choisirCreneau(await getDb(), acteur(s), id, c === "aucun" ? null : Number(c), txt(f, "commentaire"));
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: c === "aucun" ? "Réponse envoyée : l'organisateur va proposer d'autres créneaux." : "Créneau choisi : l'organisateur va le valider." };
}
export async function validerAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await validerRdv(await getDb(), acteur(s), id, Number(f.get("idCreneau")) || undefined);
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Rendez-vous validé : il est ajouté aux calendriers." };
}
export async function modifierAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await modifierRdv(await getDb(), acteur(s), id, { titre: txt(f, "titre"), modalite: txt(f, "modalite"), lieu: txt(f, "lieu"), lienVisio: txt(f, "lienVisio"), message: txt(f, "message") });
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Rendez-vous modifié : les participants sont prévenus." };
}
export async function reporterAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await reporterRdv(await getDb(), acteur(s), id, creneauxDe(f), txt(f, "motif"));
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Rendez-vous reporté : les participants choisissent un nouveau créneau." };
}
export async function annulerAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await annulerRdv(await getDb(), acteur(s), id, txt(f, "motif"));
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Rendez-vous supprimé : les participants sont prévenus." };
}

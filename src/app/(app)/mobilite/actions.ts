"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { actualiserPrimesCarburant, deciderChoix, soumettreChoix } from "@/lib/mobilite-db";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const num = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").replace(",", "."); return v === "" ? undefined : Number(v); };

export async function choisirAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), ref = (await getDateReference(db)).date;
  const r = await soumettreChoix(db, acteur(s), { mode: String(f.get("mode") ?? ""), distanceKm: num(f, "distanceKm") ?? 0, joursParMois: num(f, "joursParMois"), zones: String(f.get("zones") ?? "") || undefined,
    abonnementMensuel: num(f, "abonnementMensuel"), carburant: String(f.get("carburant") ?? "") || undefined, consommation: num(f, "consommation"), prixVeloAnnuel: num(f, "prixVeloAnnuel"),
    sourceDistance: f.get("sourceDistance") === "itineraire" ? "itineraire" : f.get("sourceDistance") === "estimation" ? "estimation" : "saisie" }, ref);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/mobilite");
  return { ok: "Choix envoyé à votre manager pour validation." };
}
export async function deciderChoixAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), ref = (await getDateReference(db)).date;
  const decision = f.get("decision") === "refuse" ? "refuse" : "valide";
  const r = await deciderChoix(db, acteur(s), Number(f.get("id")), decision, String(f.get("motif") ?? ""), ref);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/mobilite");
  await solderNotifications(await getDb(), s.idUtilisateur); return { ok: decision === "valide" ? "Choix validé : appliqué en paie au 1er du mois prochain." : "Choix refusé." };
}
export async function actualiserAction(_: Etat): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), ref = (await getDateReference(db)).date;
  const r = await actualiserPrimesCarburant(db, acteur(s), ref);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/mobilite");
  return { ok: `${r.modifies} prime(s) carburant actualisée(s) pour le mois prochain.` };
}

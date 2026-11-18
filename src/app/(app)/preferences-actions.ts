"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { ecrirePreferences, lirePreferences, ABONNEMENTS, type Abonnement } from "@/lib/preferences";
import type { Etat } from "./gta-actions";

/** Préférences personnelles (lots 43 à 45) : chacun ne modifie que les siennes. */
export async function basculerFavoriAction(href: string) {
  const s = await exigerSession(), db = await getDb(), p = await lirePreferences(db, s.idUtilisateur);
  const favoris = p.favoris.includes(href) ? p.favoris.filter((x) => x !== href) : [...p.favoris, href];
  await ecrirePreferences(db, s.idUtilisateur, { favoris });
  revalidatePath("/", "layout");
}
export async function basculerGroupeAction(id: string) {
  const s = await exigerSession(), db = await getDb(), p = await lirePreferences(db, s.idUtilisateur);
  await ecrirePreferences(db, s.idUtilisateur, { groupesReplies: p.groupesReplies.includes(id) ? p.groupesReplies.filter((x) => x !== id) : [...p.groupesReplies, id] });
}
export async function basculerVoletAction() {
  const s = await exigerSession(), db = await getDb(), p = await lirePreferences(db, s.idUtilisateur);
  await ecrirePreferences(db, s.idUtilisateur, { voletDroit: !p.voletDroit });
  revalidatePath("/", "layout");
}
export async function parametresAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const maj: Parameters<typeof ecrirePreferences>[2] = { langue: form.get("langue") === "en" ? "en" : "fr", abonnements: form.getAll("abonnements").map(String).filter((x): x is Abonnement => x in ABONNEMENTS) };
  if (form.get("retirerPhoto") === "on") maj.photo = null;
  else { const photo = String(form.get("photo") ?? ""); if (photo) maj.photo = photo; }
  const r = await ecrirePreferences(db, s.idUtilisateur, maj);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/", "layout");
  return { ok: "Paramètres enregistrés." };
}

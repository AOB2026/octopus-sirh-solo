"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { lireDefinition, lireParametres, versRecherche } from "@/lib/reporting";
import { creerRapport, modifierRapport, supprimerRapport } from "@/lib/reporting-db";
import { getDateReference } from "@/lib/parametres";

const acteur = async () => { const s = await exigerRole("RH_ADMIN", "MANAGER"); return { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }; };
const saisie = (f: FormData) => ({
  titre: String(f.get("titre") ?? ""), description: String(f.get("description") ?? ""), definition: lireDefinition(f),
  partageUtilisateurs: f.getAll("partage_u").map(Number), partageServices: f.getAll("partage_s").map(String),
});

async function enregistrer(f: FormData, mode: "nouveau" | "maj") {
  const a = await acteur(), db = await getDb();
  const id = Number(f.get("id")) || undefined;
  const s = saisie(f);
  const r = mode === "maj" && id ? await modifierRapport(db, a, id, s) : await creerRapport(db, a, s, id);
  const p = lireParametres(f, (await getDateReference(db)).date);
  if (!r.ok) redirect(`${id ? `/reporting/${id}` : "/reporting/nouveau"}?${versRecherche(s.definition, p, { titre: s.titre, erreur: r.erreur })}`);
  revalidatePath("/reporting");
  redirect(`/reporting/${r.id}?${versRecherche(s.definition, p, { ok: mode === "maj" ? "modifie" : "enregistre" })}`);
}
export async function enregistrerAction(f: FormData) { await enregistrer(f, "nouveau"); }
export async function modifierAction(f: FormData) { await enregistrer(f, "maj"); }
export async function supprimerAction(f: FormData) {
  const a = await acteur();
  await supprimerRapport(await getDb(), a, Number(f.get("id")));
  revalidatePath("/reporting"); redirect("/reporting?ok=supprime");
}

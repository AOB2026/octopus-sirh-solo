"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { affecterPosition, basculerOnboarding, creerOffreDepuisPosition, modifierEmploi, modifierPosition } from "@/lib/entree-lot80-db";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const annuelVersMensuel = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return n > 0 ? Math.round((n / 12) * 100) / 100 : null; };

/** Lot 80 : crée l'offre préremplie depuis la position et ouvre l'offre (modifiable). */
export async function creerOffreDepuisPositionAction(f: FormData) {
  const s = await exigerSession();
  const r = await creerOffreDepuisPosition(await getDb(), acteur(s), Number(txt(f, "idPoste")));
  if (!r.ok) redirect(`/entree/postes/${txt(f, "idPoste")}?erreur=${encodeURIComponent(r.erreur)}`);
  revalidatePath("/entree"); revalidatePath("/recrutement");
  redirect(`/recrutement/offres/${r.id}?${r.existante ? "existante=1" : "creee=1"}#modifier`);
}

export async function affecterPositionAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const idc = Number(txt(f, "idCollaborateur")), idp = Number(txt(f, "idPoste"));
  const motif = txt(f, "motif") === "Autre" ? txt(f, "motifAutre") || "Autre" : txt(f, "motif");
  const r = await affecterPosition(db, acteur(s), idc, idp, motif, txt(f, "commentaire"), txt(f, "dateEffet") || (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/entree"); revalidatePath(`/entree/postes/${idp}`); revalidatePath(`/collaborateurs/${idc}`);
  const [c] = await db.select({ p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where((await import("drizzle-orm")).eq(collaborateurs.idCollaborateur, idc));
  return { ok: `${c ? `${c.p} ${c.n}` : "Le salarié"} est rattaché(e) à la position.${r.liberee ? ` L'ancienne position ${r.liberee} redevient à pourvoir.` : ""}` };
}

export async function modifierEmploiAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(txt(f, "id"));
  const type = txt(f, "typeContrat") || "CDI";
  const r = await modifierEmploi(await getDb(), acteur(s), id, { intitule: txt(f, "intitule"), codeService: txt(f, "codeService"), niveauClassification: txt(f, "niveauClassification"), typeContrat: type,
    dateFinPrevue: type === "CDI" ? null : txt(f, "dateFinPrevue") || null, codeGrille: Number(txt(f, "codeGrille")), idEmploiManager: Number(txt(f, "idEmploiManager")) || null });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/entree"); revalidatePath(`/entree/emplois/${id}`);
  return { ok: "Code emploi mis à jour." };
}

export async function modifierPositionAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(txt(f, "id"));
  const r = await modifierPosition(await getDb(), acteur(s), id, { intitule: txt(f, "intitule"), etablissement: txt(f, "etablissement"), idManagerPoste: Number(txt(f, "idManagerPoste")) || null,
    typeContrat: txt(f, "typeContrat") || "CDI", salaireReference: annuelVersMensuel(txt(f, "salaireAnnuel")), niveauClassification: txt(f, "niveauClassification") });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/entree"); revalidatePath(`/entree/postes/${id}`);
  return { ok: "Position mise à jour." };
}

export async function onboardingAction(idContrat: number, cle: string, fait: boolean) {
  const s = await exigerSession();
  await basculerOnboarding(await getDb(), acteur(s), idContrat, cle, fait, `${s.prenom} ${s.nom}`);
  revalidatePath(`/entree/contrats/${idContrat}`);
}

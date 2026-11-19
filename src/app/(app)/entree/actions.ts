"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { changerStatutPoste, creerContrat, creerPoste, creerProfil, deciderContrat, dupliquerPoste } from "@/lib/entree-db";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function creerPosteAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await creerPoste(db, acteur(s), { intitule: txt(f, "intitule"), codeService: txt(f, "codeService"), etablissement: txt(f, "etablissement"), niveauClassification: txt(f, "niveauClassification"),
    typeContrat: txt(f, "typeContrat") || "CDI", salaireReference: Number(txt(f, "salaireReference").replace(",", ".")) || null, idManagerPoste: Number(txt(f, "idManagerPoste")) || null, code: txt(f, "code") || undefined });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/entree");
  return { ok: `Poste ${r.code} créé.` };
}
export async function dupliquerPosteAction(id: number) {
  const s = await exigerSession(); await dupliquerPoste(await getDb(), acteur(s), id); revalidatePath("/entree");
}
export async function statutPosteAction(id: number, statut: "ouvert" | "ferme") {
  const s = await exigerSession(); await changerStatutPoste(await getDb(), acteur(s), id, statut); revalidatePath("/entree");
}
export async function creerContratAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), ref = (await getDateReference(db)).date;
  const r = await creerContrat(db, acteur(s), Number(f.get("idPoste")), Number(f.get("idCandidat")) || null, {
    prenom: txt(f, "prenom"), nom: txt(f, "nom"), emailPerso: txt(f, "emailPerso"), dateNaissance: txt(f, "dateNaissance"), typeContrat: txt(f, "typeContrat"), dateDebut: txt(f, "dateDebut"),
    dateFin: txt(f, "dateFin") || null, salaireBrut: Number(txt(f, "salaireBrut").replace(",", ".")), tauxTemps: Number(txt(f, "tauxTemps") || "100") / 100 }, ref);
  if (!r.ok) return { erreur: r.erreur };
  redirect(`/entree/contrats/${r.id}`);
}
export async function deciderContratAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const id = Number(f.get("id"));
  const r = await deciderContrat(db, acteur(s), id, f.get("decision") === "refuser" ? "refuser" : "valider", txt(f, "motif"));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/entree/contrats/${id}`);
  await solderNotifications(await getDb(), s.idUtilisateur); return { ok: r.lien ? "Contrat signé par le RRH : le lien de signature a été envoyé au salarié (simulation)." : "Étape enregistrée." };
}
export async function creerProfilAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await creerProfil(db, acteur(s), Number(f.get("id")));
  if (!r.ok) return { erreur: r.erreur };
  redirect(`/collaborateurs/${r.idCollaborateur}?onglet=carriere`);
}

"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { changerStatutPoste, commenterContrat, creerContrat, creerPoste, creerProfil, deciderContrat, dupliquerPoste, envoyerEnValidation, genererLienInfos, inviterRedacteurs, majFichePoste, modifierContrat, resoudreCommentaire } from "@/lib/entree-db";
import type { SaisieContrat } from "@/lib/entree";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Les salaires se saisissent en annuel brut ; ils sont conservés en mensuel (12 mois) comme dans le dossier salarié. */
const annuelVersMensuel = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return n > 0 ? Math.round((n / 12) * 100) / 100 : null; };
const saisie = (f: FormData): SaisieContrat => ({ prenom: txt(f, "prenom"), nom: txt(f, "nom"), emailPerso: txt(f, "emailPerso"), dateNaissance: txt(f, "dateNaissance") || null, typeContrat: txt(f, "typeContrat"), dateDebut: txt(f, "dateDebut"),
  dateFin: txt(f, "dateFin") || null, salaireBrut: annuelVersMensuel(txt(f, "salaireAnnuel")) ?? 0, tauxTemps: Number(txt(f, "tauxTemps") || "100") / 100 });

export async function creerPosteAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await creerPoste(db, acteur(s), { intitule: txt(f, "intitule"), codeService: txt(f, "codeService"), etablissement: txt(f, "etablissement"), niveauClassification: txt(f, "niveauClassification"),
    typeContrat: txt(f, "typeContrat") || "CDI", salaireReference: annuelVersMensuel(txt(f, "salaireReference")), idManagerPoste: Number(txt(f, "idManagerPoste")) || null, code: txt(f, "code") || undefined });
  if (!r.ok) return { erreur: r.erreur };
  if (txt(f, "fichePoste").length >= 20) await majFichePoste(db, acteur(s), r.id, txt(f, "fichePoste"));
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
  const r = await creerContrat(db, acteur(s), Number(f.get("idPoste")), Number(f.get("idCandidat")) || null, saisie(f), ref);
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

const apres = async (s: Awaited<ReturnType<typeof exigerSession>>, id: number) => { revalidatePath(`/entree/contrats/${id}`); revalidatePath("/entree"); await solderNotifications(await getDb(), s.idUtilisateur, [`/entree/contrats/${id}`]); };
export async function modifierContratAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), id = Number(f.get("id"));
  const r = await modifierContrat(db, acteur(s), id, saisie(f), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Contrat mis à jour (période d'essai recalculée)." };
}
export async function inviterAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await inviterRedacteurs(await getDb(), acteur(s), id, f.getAll("redacteurs").map(Number));
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Invitation envoyée (alerte et courriel)." };
}
export async function lienInfosAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await genererLienInfos(await getDb(), acteur(s), id, f.get("envoyer") === "1", txt(f, "message"));
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: f.get("envoyer") === "1" ? "Courriel envoyé au futur salarié (simulation) avec son lien personnel." : `Lien généré : ${r.lien}` };
}
export async function envoyerValidationAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await envoyerEnValidation(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Contrat envoyé en validation RH." };
}
export async function commenterAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await commenterContrat(await getDb(), acteur(s), id, txt(f, "extrait"), txt(f, "texte"));
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: "Commentaire ajouté." };
}
export async function resoudreAction(f: FormData) {
  const s = await exigerSession(), id = Number(f.get("id"));
  await resoudreCommentaire(await getDb(), acteur(s), id, txt(f, "idCom")); await apres(s, id);
}
export async function ficheAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const r = await majFichePoste(await getDb(), acteur(s), id, txt(f, "fiche"));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/entree/postes/${id}`); return { ok: "Fiche de poste enregistrée." };
}

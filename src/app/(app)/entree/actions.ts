"use server";
import { solderNotifications } from "@/lib/solder-notifications";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { supprimerPosition, redigerContrat, retablirTexteContrat, annulerRetablissement, changerStatutPoste, commenterContrat, creerContrat, creerEmploi, creerPosition, creerPoste, majFicheEmploi, creerProfil, deciderContrat, dupliquerPoste, envoyerEnValidation, genererLienInfos, inviterRedacteurs, majFichePoste, modifierContrat, resoudreCommentaire } from "@/lib/entree-db";
import type { SaisieContrat } from "@/lib/entree";
import type { Etat } from "../gta-actions";

const acteur = (s: Awaited<ReturnType<typeof exigerSession>>) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Les salaires se saisissent en annuel brut ; ils sont conservés en mensuel (12 mois) comme dans le dossier salarié. */
const annuelVersMensuel = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return n > 0 ? Math.round((n / 12) * 100) / 100 : null; };
const saisie = (f: FormData): SaisieContrat => ({ prenom: txt(f, "prenom"), nom: txt(f, "nom"), emailPerso: txt(f, "emailPerso"), dateNaissance: txt(f, "dateNaissance") || null, typeContrat: txt(f, "typeContrat"), dateDebut: txt(f, "dateDebut"),
  // Un CDI n'a jamais de date de fin, quel que soit ce que le navigateur envoie
  dateFin: txt(f, "typeContrat") === "CDI" ? null : txt(f, "dateFin") || null, salaireBrut: annuelVersMensuel(txt(f, "salaireAnnuel")) ?? 0, tauxTemps: Number(txt(f, "tauxTemps") || "100") / 100 });

export async function creerPosteAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await creerPoste(db, acteur(s), { intitule: txt(f, "intitule"), codeService: txt(f, "codeService"), etablissement: txt(f, "etablissement"), niveauClassification: txt(f, "niveauClassification"),
    typeContrat: txt(f, "typeContrat") || "CDI", salaireReference: annuelVersMensuel(txt(f, "salaireReference")), idManagerPoste: Number(txt(f, "idManagerPoste")) || null, code: txt(f, "code") || undefined });
  if (!r.ok) return { erreur: r.erreur };
  if (txt(f, "fichePoste").length >= 20) await majFichePoste(db, acteur(s), r.id, txt(f, "fichePoste"));
  revalidatePath("/entree");
  return { ok: `Poste ${r.code} créé.` };
}
/* Lot 65 : codes emploi et positions */
const fiche = (f: FormData) => ({ mission: txt(f, "mission"), activites: txt(f, "activites"), competences: txt(f, "competences"), conditions: txt(f, "conditions") });
export async function creerEmploiAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const type = txt(f, "typeContrat") || "CDI";
  const r = await creerEmploi(db, acteur(s), { intitule: txt(f, "intitule"), codeService: txt(f, "codeService"), niveauClassification: txt(f, "niveauClassification"), typeContrat: type,
    dateFinPrevue: type === "CDI" ? null : txt(f, "dateFinPrevue") || null, codeGrille: Number(txt(f, "codeGrille")), idEmploiManager: Number(txt(f, "idEmploiManager")) || null, fiche: fiche(f), code: txt(f, "code") || undefined },
    Number(txt(f, "idOrigine")) || null);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/entree");
  return { ok: `Emploi ${r.code} créé. Ajoutez-lui des positions depuis l'onglet « Codes Emploi » (bouton +).` };
}
export async function creerPositionAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await creerPosition(db, acteur(s), Number(txt(f, "idEmploi")), { etablissement: txt(f, "etablissement"), idManagerPoste: Number(txt(f, "idManagerPoste")) || null, typeContrat: txt(f, "typeContrat"),
    salaireReference: annuelVersMensuel(txt(f, "salaireReference")), idTitulaire: Number(txt(f, "idTitulaire")) || null, code: txt(f, "code") || undefined });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/entree");
  return { ok: f.get("idTitulaire") && Number(f.get("idTitulaire")) ? `Position ${r.code} créée et pourvue.${r.liberee ? ` L'ancienne position ${r.liberee} du salarié redevient à pourvoir.` : ""}` : `Position ${r.code} créée : elle apparaît dans « Positions à pourvoir ».` };
}
export async function ficheEmploiAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await majFicheEmploi(db, acteur(s), Number(txt(f, "id")), fiche(f));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/entree");
  return { ok: "Fiche de l'emploi enregistrée." };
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
  const id = Number(f.get("id"));
  await apres(s, id); revalidatePath("/comptes");
  return { ok: r.compte ? `Profil créé. Compte de connexion : ${r.compte.email}, mot de passe provisoire ${r.compte.motDePasse} (affiché une seule fois, à changer à la première connexion).` : "Profil créé. Le compte de connexion n'a pas pu être créé : voir le module Comptes." };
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
  const h = await headers(), hote = h.get("x-forwarded-host") ?? h.get("host");
  const origine = hote ? `${h.get("x-forwarded-proto") ?? (hote.startsWith("localhost") ? "http" : "https")}://${hote}` : "";
  const r = await genererLienInfos(await getDb(), acteur(s), id, f.get("envoyer") === "1", txt(f, "message"), new Date(), origine);
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: f.get("envoyer") === "1" ? "Courriel envoyé au futur salarié (simulation) avec son lien personnel." : `Lien généré : ${r.lien}` };
}
export async function redigerAction(_: Etat, f: FormData): Promise<Etat> {
  const s = await exigerSession(), id = Number(f.get("id"));
  const articles: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("article:")) articles[k.slice(8)] = String(v);
  const titres = f.getAll("clauseTitre").map(String), textes = f.getAll("clauseTexte").map(String);
  const clausesSup = titres.map((t, i) => ({ titre: t, texte: textes[i] ?? "" }));
  const r = await redigerContrat(await getDb(), acteur(s), id, { preambule: txt(f, "preambule"), articles, clauses: txt(f, "clauses"), clausesSup });
  if (!r.ok) return { erreur: r.erreur };
  await apres(s, id); return { ok: r.n ? `Contrat enregistré : ${r.n} passage(s) rédigé(s) à la main.` : "Contrat enregistré : texte automatique." };
}
export async function retablirAction(f: FormData) {
  const s = await exigerSession(), id = Number(f.get("id"));
  await retablirTexteContrat(await getDb(), acteur(s), id); await apres(s, id);
}
export async function annulerRetablissementAction(f: FormData) {
  const s = await exigerSession(), id = Number(f.get("id"));
  await annulerRetablissement(await getDb(), acteur(s), id); await apres(s, id);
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

export async function supprimerPositionAction(f: FormData) {
  const s = await exigerSession(), db = await getDb();
  await supprimerPosition(db, acteur(s), Number(f.get("id")));
  revalidatePath("/entree");
}

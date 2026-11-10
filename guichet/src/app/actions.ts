"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession, fermerSession, ouvrirSession } from "@/lib/session";
import { authentifier, referentiel } from "@/lib/sirh";
import { agir, commenter, creerTicket, enregistrerConnexion, getReglages, setReglages } from "@/lib/tickets-db";
import { lancerRobot, reveillerRobot, robotConfigure } from "@/lib/planificateur";
import { estType, type Action, type DonneesCycle } from "@/lib/tickets";

export type Etat = { erreur?: string; ok?: string };
const texte = (v: FormDataEntryValue | null) => String(v ?? "").trim();

export async function connexion(_: Etat, form: FormData): Promise<Etat> {
  const email = texte(form.get("email")).toLowerCase(), mdp = String(form.get("motDePasse") ?? "");
  if (!email || !mdp) return { erreur: "Saisissez votre adresse e-mail et votre mot de passe du SIRH." };
  const r = await authentifier(email, mdp);
  if (!r.ok) return { erreur: r.erreur };
  const u = await enregistrerConnexion(await getDb(), r.profil);
  await ouvrirSession(u.id);
  redirect("/");
}
export async function deconnexion() { await fermerSession(); redirect("/login"); }

/** Reconstruit la demande de cycle à partir du formulaire. Les noms et libellés viennent du SIRH, jamais du navigateur. */
async function lireCycle(idSirh: number, form: FormData): Promise<DonneesCycle | string> {
  const ref = await referentiel(idSirh);
  if (!ref) return "Le SIRH est injoignable : impossible de vérifier la liste des collaborateurs et des cycles. Réessayez dans une minute.";
  const ids = form.getAll("collaborateurs").map(Number);
  const choisis = ref.collaborateurs.filter((c) => ids.includes(c.id));
  if (choisis.length !== new Set(ids).size) return "Un des collaborateurs choisis n'appartient pas à votre périmètre.";
  const cycle = ref.cycles.find((c) => c.code === texte(form.get("codeCycle")));
  if (!cycle) return "Choisissez le cycle horaire souhaité.";
  const motif = texte(form.get("motif")), precision = texte(form.get("precision"));
  return { collaborateurs: choisis.map((c) => ({ id: c.id, nom: `${c.prenom} ${c.nom}` })), codeCycle: cycle.code, libelleCycle: cycle.libelle, dateEffet: texte(form.get("dateEffet")), motif: precision ? `${motif} : ${precision}` : motif };
}

export async function creer(_: Etat, form: FormData): Promise<Etat> {
  const u = await exigerSession();
  const type = texte(form.get("type"));
  if (!estType(type)) return { erreur: "Type de demande inconnu." };
  let donneesCycle: DonneesCycle | undefined;
  if (type === "cycle_horaire") {
    const d = await lireCycle(u.idSirh, form);
    if (typeof d === "string") return { erreur: d };
    donneesCycle = d;
  }
  const r = await creerTicket(await getDb(), u, { type, titre: texte(form.get("titre")), description: texte(form.get("description")), donneesCycle });
  if (!r.ok) return { erreur: r.erreur };
  if (type === "cycle_horaire") reveillerRobot();
  redirect(`/tickets/${r.numero}?cree=1`);
}

export async function action(_: Etat, form: FormData): Promise<Etat> {
  const u = await exigerSession();
  const numero = texte(form.get("numero")), a = texte(form.get("action")) as Action;
  let donneesCycle: DonneesCycle | undefined;
  if (a === "corriger" && form.get("codeCycle")) {
    const d = await lireCycle(u.idSirh, form);
    if (typeof d === "string") return { erreur: d };
    donneesCycle = d;
  }
  const r = await agir(await getDb(), u, numero, a, { texte: texte(form.get("texte")), donneesCycle });
  if (!r.ok) return { erreur: r.erreur };
  if (r.statut === "a_executer" || r.statut === "nouveau") reveillerRobot();
  revalidatePath(`/tickets/${numero}`); revalidatePath("/");
  return { ok: "Enregistré." };
}

export async function commentaire(_: Etat, form: FormData): Promise<Etat> {
  const u = await exigerSession();
  const numero = texte(form.get("numero"));
  const r = await commenter(await getDb(), u, numero, texte(form.get("message")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/tickets/${numero}`);
  return { ok: "Message ajouté." };
}

export async function reglerRobot(_: Etat, form: FormData): Promise<Etat> {
  const u = await exigerSession();
  const r = await setReglages(await getDb(), u, { robotActif: form.get("robotActif") === "on", modeCycle: texte(form.get("modeCycle")) as "supervise" | "automatique", minutesParChangement: Number(texte(form.get("minutes")).replace(",", ".")) });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/robot");
  return { ok: "Réglages enregistrés." };
}

export async function passerRobot(_: Etat, _form: FormData): Promise<Etat> {
  const u = await exigerSession();
  if (u.role !== "RH_ADMIN") return { erreur: "Action réservée aux RH." };
  if (!robotConfigure()) return { erreur: "Le robot n'est pas configuré (adresse du SIRH ou clé manquante)." };
  if (!(await getReglages(await getDb())).robotActif) return { erreur: "Le robot est en pause : réactivez-le d'abord." };
  const b = await lancerRobot();
  revalidatePath("/robot"); revalidatePath("/");
  if (!b) return { erreur: "Le passage n'a pas pu avoir lieu." };
  return { ok: `Passage terminé : ${b.vus} demande${b.vus > 1 ? "s" : ""} vue${b.vus > 1 ? "s" : ""}, ${b.controles} contrôlée${b.controles > 1 ? "s" : ""}, ${b.executes} exécutée${b.executes > 1 ? "s" : ""}, ${b.refus} refusée${b.refus > 1 ? "s" : ""}, ${b.erreurs} erreur${b.erreurs > 1 ? "s" : ""} technique${b.erreurs > 1 ? "s" : ""}.${b.message ? " " + b.message : ""}` };
}

"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole, type Session } from "@/lib/session";
import { ouvrirPeriode, enregistrerVariables, importerAbsencesGta, validerPeriode, setParamPaie } from "@/lib/paie-db";
import type { ParamPaie } from "@/lib/paie";
import type { Etat } from "./gta-actions";

const acteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
/** Accepte « 12,5 » comme « 12.5 » ; vide = 0 ; illisible = NaN (refusé ensuite). */
const nombre = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", ".").replace(/\s/g, ""); return s === "" ? 0 : Number(s); };

export async function ouvrir(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const moteur = form.get("moteur") === "simplifie" ? "simplifie" : "complet";
  const r = await ouvrirPeriode(await getDb(), acteur(s), Number(form.get("annee")), Number(form.get("mois")), moteur);
  if (!r.ok) return { erreur: r.erreur };
  redirect(`/paie/${r.id}`);
}

export async function enregistrerLigne(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await enregistrerVariables(await getDb(), acteur(s), Number(form.get("idPeriode")), Number(form.get("idCollaborateur")), {
    hsNombre: nombre(form.get("hsNombre")), hsMajoration: nombre(form.get("hsMajoration")), primeMontant: nombre(form.get("primeMontant")),
    primeLibelle: String(form.get("primeLibelle") ?? ""), absNonRemJours: nombre(form.get("absNonRemJours")),
  });
  if (!r.ok) return { erreur: r.erreur };
  return { ok: "Enregistré" };
}

export async function importerGta(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idPeriode"));
  const r = await importerAbsencesGta(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/${id}`);
  return { ok: r.personnes === 0 ? "Aucune absence non rémunérée validée sur ce mois dans la GTA." : `${r.jours} jour${r.jours > 1 ? "s" : ""} importé${r.jours > 1 ? "s" : ""} pour ${r.personnes} personne${r.personnes > 1 ? "s" : ""}.` };
}

export async function valider(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idPeriode"));
  const r = await validerPeriode(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie");
  redirect(`/paie/${id}?valide=${r.bulletins}`); // la page passe en lecture seule : le message est porté par l'adresse
}

export async function changerParametres(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const paliers: ParamPaie["paliersAnciennete"] = [];
  for (let i = 0; i < 6; i++) {
    const a = String(form.get(`annees${i}`) ?? "").trim();
    if (a === "") continue;
    paliers.push({ annees: Number(a), pourcent: nombre(form.get(`pourcent${i}`)) });
  }
  const r = await setParamPaie(await getDb(), acteur(s), {
    tauxSalarial: nombre(form.get("tauxSalarial")), tauxPatronal: nombre(form.get("tauxPatronal")), mutuelleSalariale: nombre(form.get("mutuelleSalariale")),
    transport: nombre(form.get("transport")), ticketValeur: nombre(form.get("ticketValeur")), ticketPartEmployeur: nombre(form.get("ticketPartEmployeur")),
    heuresMensuelles: nombre(form.get("heuresMensuelles")), paliersAnciennete: paliers,
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/parametres");
  return { ok: "Paramètres enregistrés. Ils s'appliqueront aux prochaines périodes validées ; les bulletins déjà générés ne changent pas." };
}

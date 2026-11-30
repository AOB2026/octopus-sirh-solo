"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { genererCompta, genererDsn, lancerCalcul, lancerControles, transmettreEtape, validerVariables } from "@/lib/paie-cycle-db";
import type { Etat } from "../gta-actions";

const acteur = async () => { const s = await exigerRole("RH_ADMIN"); return { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }; };
const id = (f: FormData) => Number(f.get("periode"));
const fin = () => { for (const c of ["/paie", "/paie/variables", "/paie/calcul", "/paie/controles", "/paie/dsn", "/paie/comptabilisation", "/paie/anomalies", "/paie/ecarts", "/paie/datalab"]) revalidatePath(c); };

export async function validerVariablesAction(_: Etat, f: FormData): Promise<Etat> {
  const r = await validerVariables(await getDb(), await acteur(), id(f)); fin();
  return r.ok ? { ok: `Variables validées (${r.nb} salarié(s) concerné(s)). Étape suivante : lancer le calcul.` } : { erreur: r.erreur };
}
export async function lancerCalculAction(_: Etat, f: FormData): Promise<Etat> {
  const r = await lancerCalcul(await getDb(), await acteur(), id(f)); fin();
  return r.ok ? { ok: `Calcul effectué : ${r.calcules} bulletin(s)${r.modifies ? `, dont ${r.modifies} modifié(s) par rapport au calcul précédent` : ""}. Étape suivante : relancer les contrôles.` } : { erreur: r.erreur };
}
export async function lancerControlesAction(_: Etat, f: FormData): Promise<Etat> {
  const r = await lancerControles(await getDb(), await acteur(), id(f)); fin();
  return r.ok ? { ok: `Contrôles relancés : ${r.nouvelles} nouvelle(s) anomalie(s), ${r.disparues} résolue(s), ${r.ouvertes} à traiter${r.ecarts ? ` · ${r.ecarts} écart(s) de brut > 20 % vs M-1` : ""}.` } : { erreur: r.erreur };
}
export async function genererDsnAction(_: Etat, f: FormData): Promise<Etat> {
  const r = await genererDsn(await getDb(), await acteur(), id(f)); fin();
  return r.ok ? { ok: `DSN version ${r.version} générée${r.nature === "annule_remplace" ? " (annule et remplace la DSN transmise, conservée dans l'historique)" : ""}.` } : { erreur: r.erreur };
}
export async function genererComptaAction(_: Etat, f: FormData): Promise<Etat> {
  const r = await genererCompta(await getDb(), await acteur(), id(f)); fin();
  return r.ok ? { ok: `Écritures version ${r.version} générées${r.nature === "contre_passation" ? " avec contre-passation des écritures déjà transmises" : ""}.` } : { erreur: r.erreur };
}
export async function transmettreDsnAction(_: Etat, f: FormData): Promise<Etat> {
  const r = await transmettreEtape(await getDb(), await acteur(), id(f), "dsn"); fin();
  return r.ok ? { ok: "DSN marquée comme transmise (simulation). Étape suivante : comptabilisation." } : { erreur: r.erreur };
}
export async function transmettreComptaAction(_: Etat, f: FormData): Promise<Etat> {
  const r = await transmettreEtape(await getDb(), await acteur(), id(f), "compta"); fin();
  return r.ok ? { ok: "Écritures transmises à la comptabilité (simulation). Le cycle du mois est terminé." } : { erreur: r.erreur };
}

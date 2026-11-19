"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole, type Session } from "@/lib/session";
import { changerStatutRegle, enregistrerRegle } from "@/lib/regles-paie-db";
import type { SaisieRegle } from "@/lib/regles-paie";
import { getParamReg, setParamReg } from "@/lib/paie-reg-db";
import { SEUILS_DEFAUT, type Categorie, type SeuilsBase } from "@/lib/paie-reglementaire";
import { mettreAJourAnomalie, synchroniserAnomalies } from "@/lib/anomalies-paie-db";
import { enregistrerRequete, supprimerRequete } from "@/lib/datalab-db";
import type { Definition } from "@/lib/datalab";
import type { Etat } from "./gta-actions";

const acteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const texte = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const nombreOuNull = (v: FormDataEntryValue | null) => { const s = texte(v).replace(",", ".").replace(/\s/g, ""); return s === "" ? null : Number(s); };

// ───────────── Référentiel des règles (lot 34) ─────────────
export async function enregistrerRegleAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const prec = texte(form.get("idPrecedente"));
  const saisie: SaisieRegle = {
    code: texte(form.get("code")).toUpperCase(), nom: texte(form.get("nom")), description: texte(form.get("description")), categorie: texte(form.get("categorie")) as SaisieRegle["categorie"],
    origine: texte(form.get("origine")) as SaisieRegle["origine"], reference: texte(form.get("reference")), url: texte(form.get("url")),
    datePublication: texte(form.get("datePublication")) || null, dateEffet: texte(form.get("dateEffet")), dateFin: texte(form.get("dateFin")) || null,
    population: texte(form.get("population")) || "*", valeur: nombreOuNull(form.get("valeur")), unite: texte(form.get("unite")) || "EUR/mois", conditions: texte(form.get("conditions")),
    priorite: Number(texte(form.get("priorite")) || 0), fictive: form.get("fictive") === "on",
  };
  const r = await enregistrerRegle(await getDb(), acteur(s), saisie, prec ? Number(prec) : null);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/regles");
  redirect(`/paie/regles/${r.id}`);
}

export async function statutRegleAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("id")), action = texte(form.get("action")) as Parameters<typeof changerStatutRegle>[3];
  const r = await changerStatutRegle(await getDb(), acteur(s), id, action, texte(form.get("commentaire")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/regles/${id}`); revalidatePath("/paie/regles");
  return { ok: "Statut de la règle mis à jour." };
}

// ───────────── Seuils des contrôles (lot 35) ─────────────
export async function seuilsAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const p = await getParamReg(db);
  const n = (k: string, def: number) => { const v = nombreOuNull(form.get(k)); return v === null ? def : v; };
  const bases: (keyof SeuilsBase)[] = ["variationBrutPct", "variationNetPct", "primeMax", "absenceLongueJours", "heuresSupMax"];
  const parCategorie: Partial<Record<Categorie, Partial<SeuilsBase>>> = {};
  for (const c of ["non_cadre", "cadre", "apprenti", "stagiaire"] as Categorie[]) {
    const o: Partial<SeuilsBase> = {};
    for (const k of bases) { const v = nombreOuNull(form.get(`${c}_${k}`)); if (v !== null) o[k] = v; }
    if (Object.keys(o).length) parCategorie[c] = o;
  }
  const actuel = { ...SEUILS_DEFAUT, heuresSupMax: p.heuresSup.contingent / 4, ...(p.controles ?? {}) };
  const controles = {
    variationBrutPct: n("variationBrutPct", actuel.variationBrutPct), variationNetPct: n("variationNetPct", actuel.variationNetPct), primeMax: n("primeMax", actuel.primeMax),
    absenceLongueJours: n("absenceLongueJours", actuel.absenceLongueJours), heuresSupMax: n("heuresSupMax", actuel.heuresSupMax), dossierModifieJours: n("dossierModifieJours", actuel.dossierModifieJours),
    minimaBloquants: form.get("minimaBloquants") === "on", parCategorie,
  };
  const tout = [controles.variationBrutPct, controles.variationNetPct, controles.primeMax, controles.absenceLongueJours, controles.heuresSupMax, controles.dossierModifieJours, ...Object.values(parCategorie).flatMap((o) => Object.values(o))];
  if (tout.some((v) => !Number.isFinite(v) || v < 0 || v > 1_000_000)) return { erreur: "Seuils : nombres positifs attendus." };
  const r = await setParamReg(db, acteur(s), { ...p, controles });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/anomalies");
  return { ok: "Seuils enregistrés : ils s'appliquent aux prochains calculs (les périodes validées gardent leurs paramètres)." };
}

// ───────────── Centre d'anomalies (lot 35) ─────────────
export async function synchroniserAnomaliesAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await synchroniserAnomalies(await getDb(), acteur(s), Number(form.get("idPeriode")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/anomalies");
  return { ok: `Contrôles exécutés : ${r.nouvelles} nouvelle(s) anomalie(s), ${r.disparues} disparue(s), ${r.ouvertes} à traiter.` };
}

export async function anomalieAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await mettreAJourAnomalie(await getDb(), acteur(s), Number(form.get("id")), {
    action: texte(form.get("action")) as "prendre" | "justifier" | "corriger" | "rouvrir" | "commenter",
    commentaire: texte(form.get("commentaire")), decision: texte(form.get("decision")), justificatif: texte(form.get("justificatif")),
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/anomalies");
  return { ok: "Anomalie mise à jour." };
}

// ───────────── DataLab Paie (lot 36) ─────────────
export async function enregistrerRequeteAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  let definition: Definition;
  try { definition = JSON.parse(texte(form.get("definition"))); } catch { return { erreur: "Définition illisible." }; }
  const id = Number(form.get("id")) || null;
  const r = await enregistrerRequete(await getDb(), acteur(s), { id, nom: texte(form.get("nom")), description: texte(form.get("description")), partagee: form.get("partagee") === "on", definition });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/datalab");
  redirect(`/paie/datalab?requete=${r.id}`);
}
export async function supprimerRequeteAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await supprimerRequete(await getDb(), acteur(s), Number(form.get("id")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/datalab");
  redirect("/paie/datalab");
}

export async function controlesDatalabAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const { executerControlesDatalab } = await import("@/lib/anomalies-paie-db");
  const r = await executerControlesDatalab(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number(form.get("idPeriode")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/anomalies");
  return { ok: `Contrôles DataLab : ${r.nouvelles} nouvelle(s) anomalie(s), ${r.disparues} résolue(s). ${r.parControle.filter((c) => c.n > 0).map((c) => `${c.nom} (${c.n})`).join(", ") || "Aucun écart détecté."}` };
}
export async function actionGroupeeAnomaliesAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const { actionGroupee } = await import("@/lib/anomalies-paie-db");
  const ids = form.getAll("ids").map(Number).filter(Number.isInteger);
  const r = await actionGroupee(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, ids, form.get("actionGroupe") === "justifier" ? "justifier" : "prendre", String(form.get("decision") ?? ""));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/anomalies");
  return { ok: `${r.traitees} anomalie(s) traitée(s)${r.ignorees ? `, ${r.ignorees} ignorée(s) (déjà traitées ou bloquantes)` : ""}.` };
}

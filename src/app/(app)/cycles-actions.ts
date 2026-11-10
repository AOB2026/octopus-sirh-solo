"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerRole, type Session } from "@/lib/session";
import { activerCycle, affecterCycle, annulerAffectation, enregistrerCycle } from "@/lib/cycles-db";
import { creerCle, revoquerCle } from "@/lib/api-robot";
import type { Plage, Semaine } from "@/lib/cycles";
import type { Etat } from "./gta-actions";

const auteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const texte = (v: FormDataEntryValue | null) => String(v ?? "").trim();

/** Lit la grille du formulaire : pour chaque semaine s et jour j, champs d_s_j (début), f_s_j (fin), p_s_j (pause). Début et fin vides = repos. */
function lireSemaines(form: FormData): Semaine[] | string {
  const n = Math.min(Math.max(Number(form.get("nbSemaines")) || 1, 1), 4);
  const semaines: Semaine[] = [];
  for (let s = 0; s < n; s++) {
    const sem: Plage[] = [];
    for (let j = 0; j < 7; j++) {
      const d = texte(form.get(`d_${s}_${j}`)), f = texte(form.get(`f_${s}_${j}`)), p = texte(form.get(`p_${s}_${j}`));
      if (!d && !f) { sem.push(null); continue; }
      if (!d || !f) return `Semaine ${s + 1} : indiquez l'heure de début et l'heure de fin, ou laissez les deux vides pour un repos.`;
      sem.push({ debut: d.slice(0, 5), fin: f.slice(0, 5), pause: p === "" ? 0 : Number(p) });
    }
    semaines.push(sem);
  }
  return semaines;
}

export async function creerCycleAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const semaines = lireSemaines(form);
  if (typeof semaines === "string") return { erreur: semaines };
  const r = await enregistrerCycle(await getDb(), auteur(s), { code: texte(form.get("code")), libelle: texte(form.get("libelle")), description: texte(form.get("description")), semaines });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/cycles/definitions");
  return { ok: `Cycle créé.${r.alertes.length ? " À savoir : " + r.alertes.join(" ") : ""}` };
}

export async function activerCycleAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await activerCycle(await getDb(), auteur(s), Number(form.get("idCycle")), form.get("actif") === "1");
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/cycles/definitions");
  return { ok: "Enregistré." };
}

export async function affecterCycleAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const ids = form.getAll("ids").map(Number).filter(Number.isInteger);
  const r = await affecterCycle(await getDb(), auteur(s), { ids, codeCycle: texte(form.get("codeCycle")), dateEffet: texte(form.get("dateEffet")), motif: texte(form.get("motif")) });
  if (r.erreur) return { erreur: r.erreur };
  if (!r.ok) return { erreur: "Rien n'a été enregistré. " + r.resultats.filter((x) => !x.ok).map((x) => `${x.nom} : ${x.erreurs.join(" ")}`).join(" · ") };
  revalidatePath("/cycles");
  const alertes = [...new Set(r.resultats.flatMap((x) => x.alertes))];
  return { ok: `Cycle ${r.cycle!.code} attribué à ${r.resultats.length} personne${r.resultats.length > 1 ? "s" : ""}.${alertes.length ? " À savoir : " + alertes.join(" ") : ""}` };
}

export async function annulerAffectationAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await annulerAffectation(await getDb(), auteur(s), Number(form.get("idAffectation")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/cycles"); revalidatePath("/collaborateurs", "layout");
  return { ok: "Changement annulé : le cycle précédent est de nouveau en vigueur." };
}

export async function creerCleAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await creerCle(await getDb(), auteur(s), texte(form.get("nom")), form.getAll("portees").map(String));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/cycles/robot");
  return { ok: `Clé créée. Copiez-la maintenant, elle ne sera plus jamais affichée : ${r.cle}` };
}

export async function revoquerCleAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await revoquerCle(await getDb(), auteur(s), Number(form.get("idCle")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/cycles/robot");
  return { ok: "Clé révoquée : elle ne donne plus aucun accès." };
}

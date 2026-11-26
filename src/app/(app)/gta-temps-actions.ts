"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { exigerSession, type Session } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { ajouterBadgeage, annulerVariable, corrigerBadgeage, deciderJournee, definirPlanning, majConsigne, saisirVariable, supprimerBadgeage, validerJourneesEnMasse } from "@/lib/gta-temps-db";
import { ajusterCompteur, cloturerPeriode, rouvrirPeriode } from "@/lib/gta-periodes-db";
import { importerVariablesGta } from "@/lib/gta-export-paie";
import type { Etat } from "./gta-actions";

/** Actions de la GTA Distribution (lots 38 à 41). Les droits sont vérifiés dans la couche métier (manager : son équipe ; RH : tous). */
const acteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const t = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const n = (v: FormDataEntryValue | null) => Number(t(v).replace(",", ".").replace(/\s/g, ""));
const rafraichir = () => { revalidatePath("/gta/journee"); revalidatePath("/gta"); revalidatePath("/gta/saisie-masse"); };

export async function badgeageAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), a = acteur(s), op = t(form.get("op"));
  const sens = t(form.get("sens")) === "S" ? "S" as const : "E" as const;
  const r = op === "ajouter" ? await ajouterBadgeage(db, a, { idCollaborateur: n(form.get("idCollaborateur")), date: t(form.get("date")), heure: t(form.get("heure")), sens, terminal: "Saisie manuelle", motif: t(form.get("motif")) })
    : op === "corriger" ? await corrigerBadgeage(db, a, n(form.get("id")), { heure: t(form.get("heure")), sens, motif: t(form.get("motif")) })
    : await supprimerBadgeage(db, a, n(form.get("id")), t(form.get("motif")));
  if (!r.ok) return { erreur: r.erreur };
  rafraichir();
  return { ok: op === "ajouter" ? "Badgeage ajouté." : op === "corriger" ? "Badgeage corrigé : l'original est conservé dans l'historique." : "Badgeage supprimé : il reste visible dans l'historique." };
}

export async function planningAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const repos = form.get("repos") === "on";
  const r = await definirPlanning(db, acteur(s), { idCollaborateur: n(form.get("idCollaborateur")), date: t(form.get("date")), debut: repos ? null : t(form.get("debut")), fin: repos ? null : t(form.get("fin")), pause: repos ? 0 : n(form.get("pause")) || 0, activite: t(form.get("activite")), rayon: t(form.get("rayon")), motif: t(form.get("motif")) });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir();
  return { ok: "Planning de la journée modifié." };
}

export async function variableAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb(), a = acteur(s);
  const r = t(form.get("op")) === "annuler" ? await annulerVariable(db, a, n(form.get("id")), t(form.get("motif")))
    : await saisirVariable(db, a, { idCollaborateur: n(form.get("idCollaborateur")), date: t(form.get("date")), code: t(form.get("code")), quantite: n(form.get("quantite")), heureDebut: t(form.get("heureDebut")) || null, heureFin: t(form.get("heureFin")) || null, commentaire: t(form.get("commentaire")), justificatif: t(form.get("justificatif")) });
  if (!r.ok) return { erreur: r.erreur };
  rafraichir();
  return { ok: t(form.get("op")) === "annuler" ? "Variable annulée." : "Variable enregistrée." };
}

export async function consigneAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await majConsigne(await getDb(), acteur(s), n(form.get("idCollaborateur")), t(form.get("date")), t(form.get("consigne")), t(form.get("commentaire")));
  if (!r.ok) return { erreur: r.erreur };
  rafraichir();
  return { ok: "Consigne enregistrée." };
}

export async function decisionJourneeAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const decision = t(form.get("decision")) === "rejeter" ? "rejeter" as const : "valider" as const;
  const r = await deciderJournee(db, acteur(s), n(form.get("idCollaborateur")), t(form.get("date")), decision, t(form.get("commentaire")), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  rafraichir();
  return { ok: decision === "valider" ? "Journée validée." : "Journée rejetée." };
}

export async function validationCollectiveAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const ids = form.getAll("ids").map((x) => Number(x)).filter(Number.isInteger);
  if (!ids.length) return { erreur: "Aucun salarié sélectionné." };
  const r = await validerJourneesEnMasse(db, acteur(s), ids, t(form.get("debut")), t(form.get("fin")), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  rafraichir();
  return { ok: `${r.validees} journée(s) validée(s)${r.ecartees.length ? ` ; ${r.ecartees.length} écartée(s) (anomalie bloquante ou période clôturée) : ${r.ecartees.slice(0, 5).map((x) => `${x.id} le ${x.date.split("-").reverse().join("/")}`).join(", ")}${r.ecartees.length > 5 ? "…" : ""}` : ""}.` };
}

// ───────────── Périodes, compteurs, export paie (lots 40-41) ─────────────
export async function cloturerAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const r = await cloturerPeriode(db, acteur(s), n(form.get("annee")), n(form.get("mois")), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/gta/periodes");
  return { ok: `Période clôturée : variables de ${r.salaries} salarié(s) figées et prêtes pour l'import manuel en paie.` };
}
export async function rouvrirAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await rouvrirPeriode(await getDb(), acteur(s), n(form.get("annee")), n(form.get("mois")), t(form.get("motif")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/gta/periodes");
  return { ok: "Période rouverte (motif journalisé)." };
}
export async function ajusterCompteurAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession();
  const r = await ajusterCompteur(await getDb(), acteur(s), { idCollaborateur: n(form.get("idCollaborateur")), type: t(form.get("type")) === "RTT" ? "RTT" : "CP", jours: n(form.get("jours")), motif: t(form.get("motif")), dateEffet: t(form.get("dateEffet")), justificatif: t(form.get("justificatif")) });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/gta/compteurs");
  return { ok: `Compteur ajusté : nouveau solde ${r.solde.toLocaleString("fr-FR")} j (mouvement tracé).` };
}
export async function importerGtaPaieAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession();
  const id = n(form.get("idPeriode"));
  const r = await importerVariablesGta(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/${id}`); revalidatePath(`/paie/${id}/gta`);
  return { ok: `${r.importes} salarié(s) mis à jour avec les variables GTA${r.rejetes.length ? ` ; ${r.rejetes.length} rejet(s) : ${r.rejetes.slice(0, 5).map((x) => `${x.nom} (${x.motif})`).join(", ")}` : ""}.` };
}

/** Lot 76 : valider la GTA du mois et l'envoyer en paie en un clic. */
export async function validerGtaPaieAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerSession(), db = await getDb();
  const { validerGtaVersPaie } = await import("@/lib/gta-vers-paie-db");
  const r = await validerGtaVersPaie(db, acteur(s), n(form.get("annee")), n(form.get("mois")), (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/gta/periodes"); revalidatePath("/paie");
  return { ok: `GTA validée et envoyée en paie : ${r.journeesValidees} journée(s) validée(s), période clôturée, ${r.importes} salarié(s) mis à jour dans la paie${r.periodeOuverte ? " (période de paie ouverte automatiquement)" : ""}${r.rejetes.length ? `, ${r.rejetes.length} rejet(s) à traiter dans la paie` : ""}.` };
}

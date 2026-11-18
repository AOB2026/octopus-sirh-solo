"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { exigerRole, type Session } from "@/lib/session";
import {
  ajouterElement, enregistrerDossier, enregistrerVariablesReg, getParamReg, importerAbsencesGtaReg, setEntreprisePaie, setParamReg, terminerElement, validerPeriodeReg,
  type EntreprisePaie,
} from "@/lib/paie-reg-db";
import type { DossierPaie } from "@/lib/paie-admin";
import type { NatureElement, ParamReg, VariableLigne } from "@/lib/paie-reglementaire";
import type { Etat } from "./gta-actions";

const acteur = (s: Session) => ({ idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role });
const nombre = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", ".").replace(/\s/g, ""); return s === "" ? 0 : Number(s); };
const texte = (v: FormDataEntryValue | null) => String(v ?? "").trim();

export async function enregistrerAgent(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const idPeriode = Number(form.get("idPeriode")), idc = Number(form.get("idCollaborateur"));
  const lignes: VariableLigne[] = [];
  for (let i = 0; i < 6; i++) {
    const lib = texte(form.get(`ligneLibelle${i}`)), mt = nombre(form.get(`ligneMontant${i}`));
    if (!lib && !mt) continue;
    lignes.push({ nature: texte(form.get(`ligneNature${i}`)) as NatureElement, libelle: lib, montant: mt });
  }
  const mp = texte(form.get("maladieMaintienPct"));
  const r = await enregistrerVariablesReg(await getDb(), acteur(s), idPeriode, idc, {
    hs25: nombre(form.get("hs25")), hs50: nombre(form.get("hs50")), hc10: nombre(form.get("hc10")), hc25: nombre(form.get("hc25")),
    absNonRemJours: nombre(form.get("absNonRemJours")),
    maladie: { joursOuvres: nombre(form.get("maladieJoursOuvres")), joursIndemnises: nombre(form.get("maladieJoursIndemnises")), joursCarence: nombre(form.get("maladieCarence")), maintienPct: mp === "" ? null : nombre(mp) },
    lignes, verifie: form.get("verifie") === "on", commentaire: texte(form.get("commentaire")).slice(0, 500),
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/${idPeriode}`);
  revalidatePath(`/paie/${idPeriode}/agent/${idc}`);
  return { ok: "Saisie enregistrée, bulletin recalculé." };
}

export async function importerGtaComplet(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idPeriode"));
  const r = await importerAbsencesGtaReg(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/${id}`);
  return { ok: r.personnes === 0 ? "Aucune absence non rémunérée ou maladie validée sur ce mois dans la GTA." : `${r.jours} jour${r.jours > 1 ? "s" : ""} importé${r.jours > 1 ? "s" : ""} pour ${r.personnes} personne${r.personnes > 1 ? "s" : ""}.` };
}

export async function validerComplet(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idPeriode"));
  const r = await validerPeriodeReg(await getDb(), acteur(s), id);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie");
  redirect(`/paie/${id}?valide=${r.bulletins}`);
}

export async function enregistrerDossierPaie(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idCollaborateur"));
  const d: DossierPaie = {
    numeroSecu: texte(form.get("numeroSecu")), iban: texte(form.get("iban")), bic: texte(form.get("bic")),
    modePaiement: texte(form.get("modePaiement")) === "cheque" ? "cheque" : "virement",
    pasMode: texte(form.get("pasMode")) as DossierPaie["pasMode"], pasTaux: nombre(form.get("pasTaux")),
    mutuelle: texte(form.get("mutuelle")) === "dispense" ? "dispense" : "affilie", motifDispense: texte(form.get("motifDispense")),
    prevoyance: form.get("prevoyance") === "on", abonnementTransport: nombre(form.get("abonnementTransport")),
    titresRestaurant: form.get("titresRestaurant") === "on", situationFamiliale: texte(form.get("situationFamiliale")), categorie: texte(form.get("categorie")),
  };
  const r = await enregistrerDossier(await getDb(), acteur(s), id, d);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/dossiers/${id}`); revalidatePath("/paie/dossiers");
  return { ok: "Dossier de paie enregistré." };
}

export async function ajouterElementPaie(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idCollaborateur"));
  const r = await ajouterElement(await getDb(), acteur(s), id, {
    libelle: texte(form.get("libelle")), nature: texte(form.get("nature")), mode: texte(form.get("mode")), valeur: nombre(form.get("valeur")),
    dateDebut: texte(form.get("dateDebut")), dateFin: texte(form.get("dateFin")) || null,
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/dossiers/${id}`);
  return { ok: "Élément récurrent ajouté." };
}

export async function terminerElementPaie(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idCollaborateur"));
  const r = await terminerElement(await getDb(), acteur(s), Number(form.get("idElement")), texte(form.get("dateFin")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/dossiers/${id}`);
  return { ok: "Élément terminé." };
}

export async function changerParamReg(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const db = await getDb();
  const p = await getParamReg(db);
  const n = (k: string) => nombre(form.get(k));
  const nouveau: ParamReg = {
    ...p, pmss: n("pmss"), heuresLegales: n("heuresLegales"), smicHoraire: n("smicHoraire"), smicHoraireRgdu: n("smicHoraireRgdu"),
    effectif50: form.get("effectif50") === "on", atmp: n("atmp"),
    rgdu: { ...p.rgdu, actif: form.get("rgduActif") === "on", tmin: n("rgduTmin"), tdelta: n("rgduTdelta") },
    mutuelle: { cotisationMensuelle: n("mutuelleMontant"), partEmployeur: n("mutuellePart") },
    ticket: { ...p.ticket, valeur: n("ticketValeur"), partEmployeur: n("ticketPart") },
    transportPct: n("transportPct"),
    heuresSup: { ...p.heuresSup, contingent: n("contingent") },
    maladie: { carenceJours: n("carenceJours"), maintienPct: n("maintienPct") },
    calendrier: { affichage: (["toujours", "si_absence", "jamais"] as const).find((x) => x === form.get("calendrierAffichage")) ?? "toujours" },
    cotisations: p.cotisations.map((c, i) => ({ ...c, sal: n(`sal${i}`), pat: n(`pat${i}`), actif: form.get(`actif${i}`) === "on" })),
  };
  const r = await setParamReg(db, acteur(s), nouveau);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/reglementaire");
  return { ok: "Paramètres enregistrés (appliqués aux prochains calculs ; les périodes validées ne changent pas)." };
}

export async function changerEntreprisePaie(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const t = (k: string) => texte(form.get(k));
  const e: EntreprisePaie = {
    siret: t("siret"), ape: t("ape"), idcc: t("idcc"), convention: t("convention"), urssaf: t("urssaf"), caisseRetraite: t("caisseRetraite"),
    organismePrevoyance: t("organismePrevoyance"), mutuelle: t("mutuelle"), ibanEntreprise: t("ibanEntreprise"), bicEntreprise: t("bicEntreprise"), ics: t("ics"),
    jourPaiement: nombre(form.get("jourPaiement")),
  };
  const r = await setEntreprisePaie(await getDb(), acteur(s), e);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/reglementaire");
  return { ok: "Identité employeur enregistrée." };
}

// ───────────── Volet administratif (lot 26) ─────────────
import { annulerRetenue, creerRetenue } from "@/lib/paie-retenues-db";
import { genererDocumentFin, integrerSolde, type TypeDocFin } from "@/lib/paie-solde-db";
import { getDateReference } from "@/lib/parametres";

export async function creerRetenueAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const m = texte(form.get("mensualite"));
  const r = await creerRetenue(await getDb(), acteur(s), {
    idCollaborateur: Number(form.get("idCollaborateur")), type: texte(form.get("type")), libelle: texte(form.get("libelle")), creancier: texte(form.get("creancier")),
    reference: texte(form.get("reference")), montantTotal: nombre(form.get("montantTotal")), mensualite: m === "" ? null : nombre(m), dateDebut: texte(form.get("dateDebut")),
  });
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/retenues");
  return { ok: "Retenue enregistrée : elle sera prélevée sur les prochains bulletins." };
}

export async function annulerRetenueAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const r = await annulerRetenue(await getDb(), acteur(s), Number(form.get("idRetenue")));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath("/paie/retenues");
  return { ok: "Retenue annulée." };
}

function optionsSolde(form: FormData) {
  return { payerRtt: form.get("payerRtt") === "1", preavisMois: nombre(form.get("preavisMois")), preavisEffectue: form.get("preavisEffectue") !== "0", cdiProposeFinCdd: form.get("cdi") === "1" };
}
export async function integrerSoldeAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idCollaborateur"));
  const r = await integrerSolde(await getDb(), acteur(s), id, Number(form.get("idPeriode")), optionsSolde(form));
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/solde/${id}`);
  return { ok: `${r.lignes} ligne${r.lignes > 1 ? "s" : ""} ajoutée${r.lignes > 1 ? "s" : ""} au bulletin (${r.total.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €). Vérifiez-les dans la saisie de la période.` };
}
export async function genererDocFinAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idCollaborateur"));
  const db = await getDb();
  const r = await genererDocumentFin(db, acteur(s), id, texte(form.get("type")) as TypeDocFin, (await getDateReference(db)).date);
  if (!r.ok) return { erreur: r.erreur };
  revalidatePath(`/paie/solde/${id}`);
  return { ok: "Document généré et archivé dans le dossier du collaborateur." };
}

// ───────────── Import en masse (lot 32) ─────────────
import { importerVariables } from "@/lib/paie-reg-db";

export async function importerVariablesAction(_: Etat, form: FormData): Promise<Etat> {
  const s = await exigerRole("RH_ADMIN");
  const id = Number(form.get("idPeriode")), f = form.get("fichier");
  if (!(f instanceof File) || f.size === 0) return { erreur: "Choisissez le fichier CSV rempli." };
  if (f.size > 500_000) return { erreur: "Le fichier dépasse 500 Ko." };
  const octets = new Uint8Array(await f.arrayBuffer());
  let texte: string;
  try { texte = new TextDecoder("utf-8", { fatal: true }).decode(octets); } catch { texte = new TextDecoder("windows-1252").decode(octets); } // fichiers enregistrés par Excel
  const r = await importerVariables(await getDb(), acteur(s), id, texte);
  if (!r.ok) return { erreur: `Rien n'a été importé. ${r.erreurs.slice(0, 8).join(" ")}${r.erreurs.length > 8 ? ` … et ${r.erreurs.length - 8} autre(s) anomalie(s).` : ""}` };
  revalidatePath(`/paie/${id}`);
  return { ok: `${r.importes} salarié${r.importes > 1 ? "s" : ""} mis à jour. Les bulletins concernés sont recalculés et à vérifier.` };
}

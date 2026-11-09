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

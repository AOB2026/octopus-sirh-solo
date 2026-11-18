import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { gtaPeriodes, journalAudit, paiePeriodes, paieVariablesReg } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { enregistrerVariablesReg, getParamReg, lireVars, personnesPayablesReg, type VariablesSaisie } from "./paie-reg-db";
import { reglesValidees } from "./regles-paie-db";
import { reglesGta, varGta } from "./gta-temps";
import type { VariablePaieGta } from "./gta-temps-db";
import { dernierJ } from "./gta-periodes-db";

/**
 * Export MANUEL des variables GTA vers la paie (lot 41) : déclenché par la RH depuis la période de paie, jamais automatique.
 * Conditions : période de paie complète en cours, période GTA du même mois clôturée (variables figées).
 * Les champs d'heures (HS, HC) sont REMPLACÉS par les valeurs GTA ; les lignes marquées « [GTA] » d'un import précédent sont
 * remplacées (pas de doublon) ; les autres saisies de paie sont conservées. Valorisation : taux horaire = salaire temps plein / heures légales.
 */
const echec = (erreur: string) => ({ ok: false as const, erreur });
const MARQUE = " [GTA]";
const r2 = (x: number) => Math.round(x * 100) / 100;

export type LigneExport = { id: number; nom: string; statut: "pret" | "rejete" | "vide"; motif: string | null; gta: VariablePaieGta[]; avant: VariablesSaisie; apres: VariablesSaisie | null; ecarts: string[] };
export type ApercuExport = { periodePaie: { id: number; annee: number; mois: number }; periodeGta: typeof gtaPeriodes.$inferSelect; lignes: LigneExport[]; attendus: number; prets: number; rejetes: number; dejaExporte: boolean };

export async function apercuExportGta(db: Db, a: Acteur, idPeriodePaie: number): Promise<Resultat<{ apercu: ApercuExport }>> {
  if (a.role !== "RH_ADMIN") return echec("Réservé à la RH (gestionnaire paie).");
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriodePaie));
  if (!p || p.moteur !== "complet") return echec("Période de paie complète introuvable.");
  const [g] = await db.select().from(gtaPeriodes).where(and(eq(gtaPeriodes.annee, p.annee), eq(gtaPeriodes.mois, p.mois)));
  if (!g || g.statut !== "cloturee") return echec("La période GTA de ce mois n'est pas clôturée : clôturez-la dans la GTA (Anomalies, validation et clôture) avant d'importer.");
  const res = g.resultat as { salaries: { id: number; nom: string; variables: VariablePaieGta[] }[] };
  const payables = new Map((await personnesPayablesReg(db, p.annee, p.mois)).map((c) => [c.idCollaborateur, c]));
  const existantes = new Map((await db.select().from(paieVariablesReg).where(eq(paieVariablesReg.idPeriode, idPeriodePaie))).map((v) => [v.idCollaborateur, v]));
  const param = await getParamReg(db), regles = await reglesValidees(db), date = dernierJ(p.annee, p.mois);
  const lignes: LigneExport[] = [];
  for (const s of res.salaries) {
    const avant = lireVars(existantes.get(s.id));
    const utiles = s.variables.filter((v) => varGta(v.code)?.paie);
    if (!utiles.length) { lignes.push({ id: s.id, nom: s.nom, statut: "vide", motif: null, gta: s.variables, avant, apres: null, ecarts: [] }); continue; }
    const c = payables.get(s.id);
    if (!c) { lignes.push({ id: s.id, nom: s.nom, statut: "rejete", motif: "Matricule non payé sur cette période de paie (contrat, entrée ou sortie)", gta: s.variables, avant, apres: null, ecarts: [] }); continue; }
    const R = reglesGta(regles, date, c.niveauClassification);
    const tauxH = Number(c.salaireBrutMensuel) / param.heuresLegales;
    const apres: VariablesSaisie = { ...avant, hs25: 0, hs50: 0, hc10: 0, hc25: 0, lignes: avant.lignes.filter((l) => !l.libelle.endsWith(MARQUE)), maladie: { ...avant.maladie } };
    let absNr = 0;
    const ecarts: string[] = [];
    for (const v of utiles) {
      const def = varGta(v.code)!, cible = def.paie!;
      if (cible.cible === "hs25" || cible.cible === "hs50" || cible.cible === "hc10" || cible.cible === "hc25") apres[cible.cible] = r2(apres[cible.cible] + v.quantite);
      else if (cible.cible === "absNonRem") absNr += v.quantite;
      else if (cible.cible === "ligne") {
        const regle = cible.regle ? R[cible.regle].valeur : 0;
        const montant = cible.valorisation === "heures_majoration" ? v.quantite * tauxH * regle / 100 : cible.valorisation === "heures_taux_horaire" ? v.quantite * tauxH : cible.valorisation === "nombre_parametre" ? v.quantite * regle : v.quantite;
        const m = r2(montant);
        if (m !== 0) apres.lignes.push({ nature: m < 0 && cible.nature === "gain_soumis" ? "retenue_brute" : cible.nature, libelle: `${def.libelle} (${v.quantite.toLocaleString("fr-FR")} ${def.unite})${MARQUE}`.slice(-80), montant: Math.abs(m) });
      }
    }
    if (absNr) apres.absNonRemJours = r2(Math.max(avant.absNonRemJours, absNr));
    for (const k of ["hs25", "hs50", "hc10", "hc25"] as const) if (avant[k] !== apres[k]) ecarts.push(`${k.toUpperCase()} : ${avant[k]} → ${apres[k]} h`);
    if (avant.absNonRemJours !== apres.absNonRemJours) ecarts.push(`Absence non rémunérée : ${avant.absNonRemJours} → ${apres.absNonRemJours} j`);
    const anciennes = avant.lignes.filter((l) => l.libelle.endsWith(MARQUE)).length;
    if (anciennes) ecarts.push(`${anciennes} ligne(s) d'un import GTA précédent remplacée(s)`);
    lignes.push({ id: s.id, nom: s.nom, statut: "pret", motif: null, gta: s.variables, avant, apres, ecarts });
  }
  return { ok: true, apercu: { periodePaie: { id: p.id, annee: p.annee, mois: p.mois }, periodeGta: g, lignes, attendus: res.salaries.length, prets: lignes.filter((l) => l.statut === "pret").length, rejetes: lignes.filter((l) => l.statut === "rejete").length, dejaExporte: g.idPeriodePaie === p.id } };
}

/** Import définitif (après prévisualisation). Rejoue sans doublon. Les rejets sont listés dans le résultat et journalisés. */
export async function importerVariablesGta(db: Db, a: Acteur, idPeriodePaie: number): Promise<Resultat<{ importes: number; rejetes: { id: number; nom: string; motif: string }[] }>> {
  const r = await apercuExportGta(db, a, idPeriodePaie);
  if (!r.ok) return r;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriodePaie));
  if (p.statut !== "en_cours") return echec("Période de paie validée : import impossible.");
  let importes = 0;
  const rejetes = r.apercu.lignes.filter((l) => l.statut === "rejete").map((l) => ({ id: l.id, nom: l.nom, motif: l.motif ?? "" }));
  for (const l of r.apercu.lignes) {
    if (l.statut !== "pret" || !l.apres) continue;
    const e = await enregistrerVariablesReg(db, a, idPeriodePaie, l.id, { ...l.apres, verifie: false });
    if (e.ok) importes++; else rejetes.push({ id: l.id, nom: l.nom, motif: e.erreur });
  }
  await db.update(gtaPeriodes).set({ idPeriodePaie, exporteLe: new Date(), idExportePar: a.idUtilisateur }).where(eq(gtaPeriodes.id, r.apercu.periodeGta.id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_import_variables_gta", objet: String(idPeriodePaie), detail: { importes, rejetes, gta: `${p.annee}-${p.mois}` } });
  return { ok: true, importes, rejetes };
}

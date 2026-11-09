/** Volet administratif (lot 26) : retenues sur salaire (quotité saisissable) et solde de tout compte. Fonctions pures, simulation pédagogique. */
import type { NatureElement } from "./paie-reglementaire";

const r2 = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;

// ───────────── Retenues sur le net ─────────────
export const TYPES_RETENUE = ["acompte", "avance", "saisie", "opposition", "pension"] as const;
export type TypeRetenue = (typeof TYPES_RETENUE)[number];
export const LIBELLE_TYPE_RETENUE: Record<TypeRetenue, string> = {
  acompte: "Acompte sur salaire", avance: "Avance remboursable", saisie: "Saisie sur rémunération", opposition: "Opposition / cession de rémunération", pension: "Pension alimentaire",
};

/** Barème des saisies et cessions de rémunération applicable depuis le 1er janvier 2026 (décret du 24 décembre 2025), sans personne à charge. Tranches mensuelles cumulatives. */
export const BAREME_SAISIE_2026: { jusqua: number; fraction: number }[] = [
  { jusqua: 4480 / 12, fraction: 1 / 20 }, { jusqua: 8730 / 12, fraction: 1 / 10 }, { jusqua: 13000 / 12, fraction: 1 / 5 },
  { jusqua: 17270 / 12, fraction: 1 / 4 }, { jusqua: 21540 / 12, fraction: 1 / 3 }, { jusqua: 25810 / 12, fraction: 2 / 3 }, { jusqua: Infinity, fraction: 1 },
];
/** Montant mensuel insaisissable minimal (RSA pour une personne seule), à laisser dans tous les cas au salarié. */
export const FRACTION_INSAISISSABLE_2026 = 651.69;

/** Part saisissable (ou cessible) d'une rémunération nette mensuelle, par tranches cumulatives, plafonnée pour laisser le minimum insaisissable. */
export function quotiteSaisissable(netMensuel: number): number {
  if (!(netMensuel > 0)) return 0;
  let reste = netMensuel, bas = 0, total = 0;
  for (const t of BAREME_SAISIE_2026) {
    const part = Math.min(reste, t.jusqua - bas);
    if (part <= 0) break;
    total += part * t.fraction; reste -= part; bas = t.jusqua;
    if (reste <= 0) break;
  }
  return r2(Math.max(0, Math.min(total, netMensuel - FRACTION_INSAISISSABLE_2026)));
}

export type RetenueActive = { id: number; type: TypeRetenue; libelle: string; mensualite: number | null; reste: number };
export type RetenueAppliquee = { id: number; libelle: string; type: TypeRetenue; montant: number; plafonnee: boolean };

const PRIORITE: Record<TypeRetenue, number> = { pension: 0, saisie: 1, opposition: 2, avance: 3, acompte: 4 };

/**
 * Montants à retenir ce mois-ci. `netDisponible` = net à payer avant retenues. Ordre de priorité : pension alimentaire, saisie, opposition, avance, acompte.
 * Saisies et oppositions : plafonnées à la quotité saisissable (le salarié garde au moins la fraction insaisissable). La pension alimentaire n'est pas soumise au barème.
 * Aucune retenue ne peut rendre le net négatif.
 */
export function appliquerRetenues(retenues: RetenueActive[], netDisponible: number): RetenueAppliquee[] {
  let dispo = Math.max(0, netDisponible);
  let quotite = quotiteSaisissable(netDisponible);
  const out: RetenueAppliquee[] = [];
  for (const r of [...retenues].sort((a, b) => PRIORITE[a.type] - PRIORITE[b.type] || a.id - b.id)) {
    const voulu = Math.min(r.reste, r.mensualite ?? r.reste);
    if (!(voulu > 0)) continue;
    let plafond = dispo;
    if (r.type === "saisie" || r.type === "opposition") plafond = Math.min(dispo, quotite);
    const m = r2(Math.min(voulu, plafond));
    if (m <= 0) continue;
    dispo = r2(dispo - m);
    if (r.type === "saisie" || r.type === "opposition") quotite = r2(quotite - m);
    out.push({ id: r.id, libelle: r.libelle, type: r.type, montant: m, plafonnee: m < r2(voulu) });
  }
  return out;
}

export function verifierRetenue(r: { type: string; libelle: string; montantTotal: number; mensualite: number | null; dateDebut: string }): string | null {
  if (!(TYPES_RETENUE as readonly string[]).includes(r.type)) return "Type de retenue inconnu.";
  if (!r.libelle.trim()) return "Un libellé est obligatoire.";
  if (!(Number.isFinite(r.montantTotal) && r.montantTotal > 0 && r.montantTotal <= 1_000_000)) return "Montant total positif attendu.";
  if (r.mensualite !== null && !(Number.isFinite(r.mensualite) && r.mensualite > 0 && r.mensualite <= r.montantTotal)) return "La mensualité doit être positive et ne peut dépasser le montant total.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.dateDebut)) return "Date de début invalide.";
  return null;
}

// ───────────── Solde de tout compte ─────────────
export type EntreeSolde = {
  motif: string; typeContrat: string; dateEmbauche: string; dateSortie: string;
  salaireMensuel: number;          // brut mensuel de référence (temps plein ou temps partiel réel)
  soldeCp: number; soldeRtt: number; payerRtt: boolean;
  preavisMois: number; preavisEffectue: boolean;   // préavis dû et effectué (si non effectué à l'initiative de l'employeur : indemnité compensatrice)
  cdiProposeFinCdd: boolean;        // CDI proposé à l'issue du CDD : pas d'indemnité de précarité
  joursOuvresMois?: number;
};
export type LigneSolde = { code: string; libelle: string; nature: NatureElement; montant: number; detail: string };
export type ResultatSolde = { anciennete: number; lignes: LigneSolde[]; total: number; alertes: string[] };

const jours = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/** Ancienneté en années décimales (jour de sortie inclus). */
export const ancienneteAnnees = (debut: string, fin: string) => Math.max(0, (jours(debut, fin) + 1) / 365.25);

/** Indemnité légale de licenciement : 1/4 de mois par année jusqu'à 10 ans, 1/3 au-delà, pour 8 mois d'ancienneté ininterrompue au moins. */
export function indemniteLegaleLicenciement(anciennete: number, salaireRef: number): number {
  if (anciennete < 8 / 12) return 0;
  const a = Math.min(anciennete, 10), b = Math.max(0, anciennete - 10);
  return r2(salaireRef * (a / 4 + b / 3));
}
/** Indemnité de départ à la retraite à l'initiative du salarié (minimum légal) : 0,5 mois dès 10 ans, 1 dès 15, 1,5 dès 20, 2 dès 30. */
export function indemniteDepartRetraite(anciennete: number, salaireRef: number): number {
  const mois = anciennete >= 30 ? 2 : anciennete >= 20 ? 1.5 : anciennete >= 15 ? 1 : anciennete >= 10 ? 0.5 : 0;
  return r2(salaireRef * mois);
}

export function calculerSolde(e: EntreeSolde): ResultatSolde {
  const lignes: LigneSolde[] = [], alertes: string[] = [];
  const anc = ancienneteAnnees(e.dateEmbauche, e.dateSortie);
  const joursMois = e.joursOuvresMois ?? 21.67;
  const jour = e.salaireMensuel / joursMois;
  if (e.soldeCp > 0) lignes.push({ code: "ICCP", libelle: "Indemnité compensatrice de congés payés", nature: "gain_soumis", montant: r2(e.soldeCp * jour), detail: `${e.soldeCp} jour(s) × ${r2(jour)} € (salaire ÷ ${joursMois} jours ouvrés)` });
  if (e.payerRtt && e.soldeRtt > 0) lignes.push({ code: "RTT", libelle: "Solde de RTT payé", nature: "gain_soumis", montant: r2(e.soldeRtt * jour), detail: `${e.soldeRtt} jour(s) × ${r2(jour)} €` });
  const m = e.motif;
  if (m === "Licenciement" || m === "Rupture conventionnelle") {
    if (m === "Licenciement" && !e.preavisEffectue && e.preavisMois > 0) {
      const ind = r2(e.salaireMensuel * e.preavisMois);
      lignes.push({ code: "PREAVIS", libelle: "Indemnité compensatrice de préavis", nature: "gain_soumis", montant: ind, detail: `${e.preavisMois} mois de salaire` });
      lignes.push({ code: "CP_PREAVIS", libelle: "Congés payés sur préavis (10 %)", nature: "gain_soumis", montant: r2(ind * 0.1), detail: "10 % de l'indemnité de préavis" });
    }
    const legale = indemniteLegaleLicenciement(anc, e.salaireMensuel);
    if (legale > 0) lignes.push({ code: "INDEM_LEG", libelle: m === "Licenciement" ? "Indemnité légale de licenciement" : "Indemnité de rupture conventionnelle (minimum légal)", nature: "gain_non_soumis", montant: legale, detail: `Ancienneté ${anc.toFixed(2).replace(".", ",")} an(s) ; ¼ de mois par année jusqu'à 10 ans, ⅓ au-delà` });
    else alertes.push("Ancienneté inférieure à 8 mois : pas d'indemnité légale de licenciement.");
    alertes.push("Le montant réel peut dépendre de la convention collective (IDCC 2216), du salaire de référence (moyenne des 12 ou 3 derniers mois) et d'un accord négocié : à vérifier.");
    if (m === "Rupture conventionnelle") alertes.push("Rupture conventionnelle : la part d'indemnité exonérée et le forfait social ne sont pas calculés ici.");
  } else if (m === "Retraite") {
    const ind = indemniteDepartRetraite(anc, e.salaireMensuel);
    if (ind > 0) lignes.push({ code: "INDEM_RET", libelle: "Indemnité de départ à la retraite", nature: "gain_soumis", montant: ind, detail: "Minimum légal, départ volontaire" });
    else alertes.push("Moins de 10 ans d'ancienneté : pas d'indemnité légale de départ à la retraite.");
  } else if (m === "Fin de CDD") {
    if (e.typeContrat !== "CDD") alertes.push("Motif « Fin de CDD » sur un contrat qui n'est pas un CDD.");
    else if (e.cdiProposeFinCdd) alertes.push("CDI proposé à l'issue du CDD : pas d'indemnité de fin de contrat.");
    else {
      const mois = Math.max(0, (jours(e.dateEmbauche, e.dateSortie) + 1) / 30.4375);
      const brut = r2(e.salaireMensuel * mois);
      lignes.push({ code: "PRECARITE", libelle: "Indemnité de fin de contrat (précarité)", nature: "gain_soumis", montant: r2(brut * 0.1), detail: `10 % de la rémunération brute estimée du contrat (${brut.toLocaleString("fr-FR")} €)` });
    }
  } else if (m === "Démission" || m === "Fin de période d'essai" || m === "Mutation" || m === "Autre" || m === "Fin de stage ou d'alternance") {
    if (m === "Fin de stage ou d'alternance" && e.typeContrat !== "Alternance" && e.typeContrat !== "Stage") alertes.push("Motif de fin de stage ou d'alternance sur un autre type de contrat.");
  }
  const total = r2(lignes.reduce((s, l) => s + l.montant, 0));
  return { anciennete: r2(anc), lignes, total, alertes };
}

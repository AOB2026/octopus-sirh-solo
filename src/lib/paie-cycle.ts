import { createHash } from "node:crypto";
import type { ResultatReg } from "./paie-reglementaire";

/**
 * Lot 81 : chaîne de paie intégrée. Fonctions pures : empreintes, agrégats communs (source unique), égalités de cohérence
 * et statut des cinq étapes du cycle Variables → Calcul → Contrôles → DSN → Comptabilisation.
 */

/** Empreinte stable (clés triées) : deux données identiques donnent la même empreinte, quelle que soit l'ordre des clés. */
export function empreinte(x: unknown): string {
  const stable = (v: unknown): unknown => Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])])) : v;
  return createHash("sha256").update(JSON.stringify(stable(x))).digest("hex").slice(0, 24);
}

const r2 = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;
const somme = (l: number[]) => r2(l.reduce((a, b) => a + b, 0));

export type TotauxPaie = { effectif: number; brut: number; cotisationsSalariales: number; cotisationsPatronales: number; netSocial: number; netImposable: number; pas: number; retenues: number; netAPayer: number; coutEmployeur: number; heures: number };

/** Agrégats de la période, calculés UNE SEULE FOIS depuis les résultats du moteur : utilisés par Contrôles, DSN, Comptabilisation et DataLab. */
export function totauxResultats(rs: ResultatReg[]): TotauxPaie {
  const s = (f: (t: ResultatReg["totaux"]) => number) => somme(rs.map((r) => f(r.totaux)));
  return { effectif: rs.length, brut: s((t) => t.brut), cotisationsSalariales: s((t) => t.cotisationsSalariales), cotisationsPatronales: s((t) => t.cotisationsPatronales), netSocial: s((t) => t.netSocial),
    netImposable: s((t) => t.netImposable), pas: s((t) => t.pas), retenues: s((t) => Math.abs(t.retenuesApresImpot)), netAPayer: s((t) => t.netAPayer), coutEmployeur: s((t) => t.coutEmployeur), heures: s((t) => t.heures) };
}

export type Egalite = { libelle: string; valeurs: { source: string; montant: number | null }[]; ok: boolean };
/**
 * Égalités du cycle : Σ bulletins = contrôles = DSN = comptabilité (brut / compte 641100, PAS / compte 442100, net / compte 421000).
 * Une valeur absente (étape pas encore produite) n'est pas comparée.
 */
export function egalites(calcul: TotauxPaie | null, controles: TotauxPaie | null, dsn: TotauxPaie | null, compta: { c641100: number; c442100: number; c421000: number } | null): Egalite[] {
  const ligne = (libelle: string, v: { source: string; montant: number | null }[]): Egalite => {
    const presents = v.filter((x) => x.montant !== null).map((x) => x.montant as number);
    return { libelle, valeurs: v, ok: presents.every((x) => Math.abs(x - presents[0]) < 0.005) };
  };
  return [
    ligne("Brut", [{ source: "Σ bulletins", montant: calcul?.brut ?? null }, { source: "Contrôles", montant: controles?.brut ?? null }, { source: "DSN", montant: dsn?.brut ?? null }, { source: "Compte 641100", montant: compta?.c641100 ?? null }]),
    ligne("Prélèvement à la source", [{ source: "Σ bulletins", montant: calcul?.pas ?? null }, { source: "Contrôles", montant: controles?.pas ?? null }, { source: "DSN", montant: dsn?.pas ?? null }, { source: "Compte 442100", montant: compta?.c442100 ?? null }]),
    ligne("Net payé", [{ source: "Σ bulletins", montant: calcul?.netAPayer ?? null }, { source: "Contrôles", montant: controles?.netAPayer ?? null }, { source: "DSN", montant: dsn?.netAPayer ?? null }, { source: "Compte 421000", montant: compta?.c421000 ?? null }]),
  ];
}

/** Contre-passation d'écritures déjà transmises : mêmes comptes, débit et crédit inversés (l'historique initial est conservé). */
export function contrePasser<E extends { libelle: string; debit: number; credit: number }>(l: E[]): E[] {
  return l.map((e) => ({ ...e, libelle: `Contre-passation : ${e.libelle}`, debit: e.credit, credit: e.debit }));
}

/* ───────────── Statut des étapes ───────────── */

export type CleEtape = "variables" | "calcul" | "controles" | "dsn" | "compta";
export type StatutEtape = "termine" | "en_cours" | "a_faire" | "a_actualiser" | "bloque";
export type Etape = { cle: CleEtape; numero: number; titre: string; statut: StatutEtape; detail: string; href: string };
export const LIBELLE_STATUT: Record<StatutEtape, string> = { termine: "Terminé", en_cours: "En cours", a_faire: "À faire", a_actualiser: "À actualiser", bloque: "Bloqué" };
export const ICONE_STATUT: Record<StatutEtape, string> = { termine: "✓", en_cours: "●", a_faire: "○", a_actualiser: "↻", bloque: "🔒" };

/** Faits observés sur la période, à partir desquels le statut de chaque étape est déduit (aucun statut saisi à la main). */
export type FaitsCycle = {
  idPeriode: number; cloturee: boolean;
  variables: { validees: boolean; modifieesDepuis: boolean; nbSaisies: number };
  calcul: { lance: boolean; effectif: number; obsoletes: number; manquants: number; parVariables: number };
  controles: { lances: boolean; aJour: boolean; bloquantes: number; alertes: number };
  dsn: { produite: boolean; aJour: boolean; transmise: boolean; transmiseObsolete: boolean; version: number };
  compta: { produite: boolean; aJour: boolean; transmise: boolean; transmiseObsolete: boolean; version: number };
};

/** Déduit les cinq étapes, la progression et la prochaine action à effectuer. */
export function etapesCycle(f: FaitsCycle): { etapes: Etape[]; terminees: number; prochaine: { texte: string; lien: string; libelleLien: string } | null } {
  const q = `?periode=${f.idPeriode}`;
  const e: Etape[] = [];
  // ① Variables
  const v: StatutEtape = f.cloturee || (f.variables.validees && !f.variables.modifieesDepuis) ? "termine" : f.variables.modifieesDepuis ? "a_actualiser" : "en_cours";
  e.push({ cle: "variables", numero: 1, titre: "Variables", statut: v, href: `/paie/variables${q}`,
    detail: v === "termine" ? `${f.variables.nbSaisies} salarié(s) avec variables, validées` : v === "a_actualiser" ? "Des variables ont été modifiées depuis leur validation : validez-les à nouveau." : "Saisissez les variables du mois puis validez-les." });
  // ② Calcul
  const calcAJour = f.calcul.lance && f.calcul.obsoletes === 0 && f.calcul.manquants === 0;
  const c: StatutEtape = f.cloturee ? "termine" : v !== "termine" ? (f.calcul.lance ? "a_actualiser" : "bloque") : !f.calcul.lance ? "a_faire" : calcAJour ? "termine" : "a_actualiser";
  e.push({ cle: "calcul", numero: 2, titre: "Calcul", statut: c, href: `/paie/calcul${q}`,
    detail: c === "termine" ? `${f.calcul.effectif} bulletin(s) calculé(s), à jour` : c === "a_actualiser"
      ? (f.calcul.parVariables > 0 ? `Une variable de paie a été modifiée depuis le dernier calcul (${f.calcul.parVariables} salarié(s)). Recalculez la paie pour poursuivre le cycle.` : v !== "termine" ? "Les variables doivent être validées à nouveau avant de recalculer." : `${f.calcul.obsoletes + f.calcul.manquants} salarié(s) à recalculer (dossier, éléments ou effectif modifiés depuis le calcul).`)
      : c === "bloque" ? "Validez d'abord les variables du mois." : "Lancez le calcul de la paie." });
  // ③ Contrôles
  const ct: StatutEtape = f.cloturee ? "termine" : c !== "termine" ? (f.controles.lances ? "a_actualiser" : "bloque") : !f.controles.lances || !f.controles.aJour ? (f.controles.lances ? "a_actualiser" : "a_faire") : f.controles.bloquantes > 0 ? "en_cours" : "termine";
  e.push({ cle: "controles", numero: 3, titre: "Contrôles", statut: ct, href: `/paie/controles${q}`,
    detail: ct === "termine" ? `Aucune anomalie bloquante${f.controles.alertes ? ` · ${f.controles.alertes} alerte(s) à examiner` : ""}` : ct === "en_cours" ? `${f.controles.bloquantes} anomalie(s) bloquante(s) à traiter avant de générer la DSN.`
      : ct === "a_actualiser" ? "Le calcul a changé depuis les derniers contrôles : relancez les contrôles." : ct === "bloque" ? "Le calcul doit être à jour avant les contrôles." : "Lancez les contrôles de paie." });
  // ④ DSN
  const d: StatutEtape = f.cloturee && !f.dsn.produite ? "termine" : ct !== "termine" ? (f.dsn.produite ? "a_actualiser" : "bloque") : !f.dsn.produite ? "a_faire" : !f.dsn.aJour ? "a_actualiser" : f.dsn.transmise ? "termine" : "en_cours";
  e.push({ cle: "dsn", numero: 4, titre: "DSN", statut: d, href: `/paie/dsn${q}`,
    detail: d === "termine" ? (f.cloturee && !f.dsn.produite ? "Période clôturée : états disponibles" : `DSN version ${f.dsn.version} transmise`) : d === "en_cours" ? `DSN version ${f.dsn.version} prête : à transmettre.`
      : d === "a_actualiser" ? (f.dsn.transmiseObsolete ? "Une DSN a déjà été transmise : après correction, produisez une DSN « annule et remplace »." : "Les résultats de paie ont changé : la DSN préparée est obsolète, régénérez-la.")
      : d === "bloque" ? (ct === "en_cours" ? "Bloquée par les anomalies bloquantes des contrôles." : "Les contrôles doivent être terminés.") : "Générez la DSN du mois." });
  // ⑤ Comptabilisation
  const dsnOk = d === "termine" || d === "en_cours";
  const k: StatutEtape = f.cloturee && !f.compta.produite ? "termine" : !dsnOk ? (f.compta.produite ? "a_actualiser" : "bloque") : !f.compta.produite ? "a_faire" : !f.compta.aJour ? "a_actualiser" : f.compta.transmise ? "termine" : "en_cours";
  e.push({ cle: "compta", numero: 5, titre: "Comptabilisation", statut: k, href: `/paie/comptabilisation${q}`,
    detail: k === "termine" ? (f.cloturee && !f.compta.produite ? "Période clôturée : écritures disponibles" : `Écritures version ${f.compta.version} transmises`) : k === "en_cours" ? `Écritures version ${f.compta.version} générées : à transmettre à la comptabilité.`
      : k === "a_actualiser" ? (f.compta.transmiseObsolete ? "Écritures déjà transmises : générez la contre-passation et les nouvelles écritures." : "Les résultats de paie ont changé : régénérez les écritures.")
      : k === "bloque" ? "La DSN du mois doit être générée et à jour." : "Générez les écritures de paie (OD)." });
  const terminees = e.filter((x) => x.statut === "termine").length;
  const premiere = e.find((x) => x.statut !== "termine");
  const LIENS: Record<CleEtape, string> = { variables: "Ouvrir la saisie des variables", calcul: "Ouvrir le calcul", controles: f.controles.bloquantes > 0 && ct === "en_cours" ? "Voir les anomalies" : "Ouvrir les contrôles", dsn: "Ouvrir la DSN", compta: "Ouvrir la comptabilisation" };
  const prochaine = premiere ? { texte: premiere.detail, lien: premiere.cle === "controles" && ct === "en_cours" ? `/paie/anomalies?periode=${f.idPeriode}&priorite=bloquant` : premiere.href, libelleLien: LIENS[premiere.cle] } : null;
  return { etapes: e, terminees, prochaine };
}

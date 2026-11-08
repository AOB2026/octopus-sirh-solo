import { ancienneteEnMois } from "./gta";

/** Moteur de paie SIMPLIFIÉ (simulation pédagogique, cotisations forfaitaires non conformes à la législation). Calcul en centimes. */

export type ParamPaie = {
  tauxSalarial: number;          // % du brut total
  tauxPatronal: number;          // % du brut total
  mutuelleSalariale: number;     // € par mois, part salariale
  transport: number;             // € par mois, indemnité forfaitaire
  ticketValeur: number;          // € valeur faciale
  ticketPartEmployeur: number;   // % de la valeur faciale pris en charge par l'employeur
  paliersAnciennete: { annees: number; pourcent: number }[]; // prime en % du salaire de base
  heuresMensuelles: number;      // base de calcul du taux horaire (temps plein)
};

export const PARAM_PAIE_DEFAUT: ParamPaie = {
  tauxSalarial: 22, tauxPatronal: 42, mutuelleSalariale: 25, transport: 40,
  ticketValeur: 9, ticketPartEmployeur: 60,
  paliersAnciennete: [{ annees: 3, pourcent: 1 }, { annees: 5, pourcent: 2 }, { annees: 10, pourcent: 3 }, { annees: 15, pourcent: 4 }],
  heuresMensuelles: 151.67,
};

export type VariablesMois = { hsNombre: number; hsMajoration: number; primeMontant: number; primeLibelle: string; absNonRemJours: number };
export const VARIABLES_VIDES: VariablesMois = { hsNombre: 0, hsMajoration: 25, primeMontant: 0, primeLibelle: "", absNonRemJours: 0 };

export type EntreePaie = {
  salaireBrutMensuel: number; tauxTemps: number; dateEmbauche: string;
  finPeriode: string;            // dernier jour du mois (AAAA-MM-JJ)
  joursOuvresMois: number;
  variables: VariablesMois;
};

export type Ligne = { code: string; libelle: string; base: number | null; taux: number | null; montant: number; sens: "gain" | "retenue" | "info" };
export type ResultatPaie = {
  lignes: Ligne[];
  brutTotal: number; cotisationsSalariales: number; mutuelle: number; netAPayer: number;
  cotisationsPatronales: number; coutEmployeur: number;
  tickets: { nombre: number; valeur: number; partEmployeur: number };
};

const c = (euros: number) => Math.round(euros * 100 + Number.EPSILON * Math.sign(euros));
const e = (cents: number) => cents / 100;

/** Valide un jeu de paramètres saisi par l'utilisateur : renvoie les erreurs lisibles. */
export function verifierParametres(p: ParamPaie): string[] {
  const err: string[] = [];
  const pct = (v: number, n: string) => { if (!Number.isFinite(v) || v < 0 || v > 100) err.push(`${n} : un pourcentage entre 0 et 100 est attendu.`); };
  const mt = (v: number, n: string) => { if (!Number.isFinite(v) || v < 0 || v > 100000) err.push(`${n} : un montant positif est attendu.`); };
  pct(p.tauxSalarial, "Taux salarial"); pct(p.tauxPatronal, "Taux patronal"); pct(p.ticketPartEmployeur, "Part employeur des tickets");
  mt(p.mutuelleSalariale, "Mutuelle"); mt(p.transport, "Indemnité de transport"); mt(p.ticketValeur, "Valeur du ticket");
  if (!(p.heuresMensuelles >= 100 && p.heuresMensuelles <= 200)) err.push("Heures mensuelles : entre 100 et 200 attendues.");
  const annees = p.paliersAnciennete.map((x) => x.annees);
  if (p.paliersAnciennete.some((x) => !Number.isInteger(x.annees) || x.annees < 1 || x.annees > 60 || !(x.pourcent >= 0 && x.pourcent <= 50))) err.push("Paliers d'ancienneté : années entières (1 à 60) et pourcentage (0 à 50).");
  if (new Set(annees).size !== annees.length) err.push("Paliers d'ancienneté : deux paliers ont la même ancienneté.");
  return err;
}

export function calculerBulletin(a: EntreePaie, p: ParamPaie): ResultatPaie {
  const v = a.variables;
  const lignes: Ligne[] = [];
  const baseC = c(a.salaireBrutMensuel * a.tauxTemps);
  lignes.push({ code: "BASE", libelle: "Salaire de base", base: a.salaireBrutMensuel, taux: Math.round(a.tauxTemps * 10000) / 100, montant: e(baseC), sens: "gain" });
  let brutC = baseC;

  const jAbs = Math.min(Math.max(v.absNonRemJours, 0), a.joursOuvresMois);
  if (jAbs > 0 && a.joursOuvresMois > 0) {
    const m = -Math.round((baseC * jAbs) / a.joursOuvresMois);
    lignes.push({ code: "ABS", libelle: "Absence non rémunérée", base: jAbs, taux: null, montant: e(m), sens: "retenue" });
    brutC += m;
  }
  const annees = Math.floor(ancienneteEnMois(a.dateEmbauche, a.finPeriode) / 12);
  const palier = [...p.paliersAnciennete].sort((x, y) => y.annees - x.annees).find((x) => x.annees <= annees);
  if (palier && palier.pourcent > 0) {
    const m = Math.round((baseC * palier.pourcent) / 100);
    lignes.push({ code: "ANC", libelle: `Prime d'ancienneté (${palier.annees} ans et plus)`, base: e(baseC), taux: palier.pourcent, montant: e(m), sens: "gain" });
    brutC += m;
  }
  if (p.transport > 0) { const m = c(p.transport); lignes.push({ code: "TRA", libelle: "Indemnité de transport", base: null, taux: null, montant: e(m), sens: "gain" }); brutC += m; }
  if (v.hsNombre > 0) {
    const m = Math.round(((a.salaireBrutMensuel / p.heuresMensuelles) * (1 + v.hsMajoration / 100) * v.hsNombre) * 100);
    lignes.push({ code: "HS", libelle: `Heures supplémentaires majorées à ${v.hsMajoration} %`, base: v.hsNombre, taux: Math.round((a.salaireBrutMensuel / p.heuresMensuelles) * (1 + v.hsMajoration / 100) * 100) / 100, montant: e(m), sens: "gain" });
    brutC += m;
  }
  if (v.primeMontant > 0) { const m = c(v.primeMontant); lignes.push({ code: "PRI", libelle: v.primeLibelle.trim() || "Prime exceptionnelle", base: null, taux: null, montant: e(m), sens: "gain" }); brutC += m; }

  const cotSalC = Math.round((brutC * p.tauxSalarial) / 100);
  lignes.push({ code: "COTS", libelle: "Cotisations salariales (forfait)", base: e(brutC), taux: p.tauxSalarial, montant: -e(cotSalC), sens: "retenue" });
  const mutC = c(p.mutuelleSalariale);
  lignes.push({ code: "MUT", libelle: "Mutuelle (part salariale)", base: null, taux: null, montant: -e(mutC), sens: "retenue" });
  const netC = brutC - cotSalC - mutC;

  const nbTickets = Math.max(a.joursOuvresMois - jAbs, 0);
  const partEmpC = Math.round(nbTickets * c(p.ticketValeur) * p.ticketPartEmployeur / 100);
  if (p.ticketValeur > 0 && nbTickets > 0) lignes.push({ code: "TR", libelle: "Tickets restaurant (hors net)", base: nbTickets, taux: p.ticketValeur, montant: e(partEmpC), sens: "info" });

  const cotPatC = Math.round((brutC * p.tauxPatronal) / 100);
  return {
    lignes, brutTotal: e(brutC), cotisationsSalariales: e(cotSalC), mutuelle: e(mutC), netAPayer: e(netC),
    cotisationsPatronales: e(cotPatC), coutEmployeur: e(brutC + cotPatC),
    tickets: { nombre: nbTickets, valeur: p.ticketValeur, partEmployeur: e(partEmpC) },
  };
}

export const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const libelleMois = (annee: number, mois: number) => `${MOIS[mois - 1]} ${annee}`;
export const premierJour = (annee: number, mois: number) => `${annee}-${String(mois).padStart(2, "0")}-01`;
export const dernierJour = (annee: number, mois: number) => `${annee}-${String(mois).padStart(2, "0")}-${String(new Date(Date.UTC(annee, mois, 0)).getUTCDate()).padStart(2, "0")}`;

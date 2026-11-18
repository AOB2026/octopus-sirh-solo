/**
 * GTA Distribution : moteur de calcul des temps (lot 37). Fonctions pures, déterministes et testables.
 * Les valeurs réglementaires et conventionnelles NE SONT PAS codées ici : elles viennent du référentiel des règles sourcées
 * (codes GTA_*), avec leur source ; les valeurs de démonstration y sont marquées « fictives » jusqu'à validation par un expert.
 */
import { enMinutes } from "./cycles";
import { regleRetenue, type Regle } from "./regles-paie";

// ───────────── Règles ─────────────
export type CodeRegleGta =
  | "GTA_REPOS_QUOTIDIEN" | "GTA_DUREE_MAX_JOUR" | "GTA_DUREE_MAX_SEMAINE" | "GTA_AMPLITUDE_MAX" | "GTA_PAUSE_SEUIL" | "GTA_PAUSE_MIN"
  | "GTA_NUIT_DEBUT" | "GTA_NUIT_FIN" | "GTA_SEUIL_HS" | "GTA_HS25_PLAFOND" | "GTA_HC10_PLAFOND" | "GTA_TOLERANCE_RETARD" | "GTA_TOLERANCE_DEPART"
  | "GTA_ARRONDI" | "GTA_ECRETAGE_ARRIVEE" | "GTA_MAJ_NUIT" | "GTA_MAJ_DIMANCHE" | "GTA_MAJ_FERIE" | "GTA_INDEMNITE_REPAS" | "GTA_PANIER" | "GTA_PRIME_ASTREINTE";
type DefRegle = { code: CodeRegleGta; nom: string; valeur: number; unite: string; origine: "legal" | "idcc" | "accord" | "employeur"; reference: string; url?: string };
/** Valeurs de démonstration (toutes marquées fictives à l'initialisation, à valider par un expert GTA, paie et juridique). */
export const REGLES_GTA_DEMO: DefRegle[] = [
  { code: "GTA_REPOS_QUOTIDIEN", nom: "Repos quotidien minimal", valeur: 11, unite: "h", origine: "legal", reference: "Code du travail, art. L3131-1 (à vérifier)", url: "https://www.legifrance.gouv.fr/" },
  { code: "GTA_DUREE_MAX_JOUR", nom: "Durée quotidienne maximale de travail effectif", valeur: 10, unite: "h", origine: "legal", reference: "Code du travail, art. L3121-18 (à vérifier)", url: "https://www.legifrance.gouv.fr/" },
  { code: "GTA_DUREE_MAX_SEMAINE", nom: "Durée hebdomadaire maximale", valeur: 48, unite: "h", origine: "legal", reference: "Code du travail, art. L3121-20 (à vérifier)", url: "https://www.legifrance.gouv.fr/" },
  { code: "GTA_AMPLITUDE_MAX", nom: "Amplitude journalière maximale", valeur: 13, unite: "h", origine: "legal", reference: "Déduite du repos quotidien de 11 h (à vérifier)" },
  { code: "GTA_PAUSE_SEUIL", nom: "Durée de travail ouvrant droit à une pause", valeur: 6, unite: "h", origine: "legal", reference: "Code du travail, art. L3121-16 (à vérifier)", url: "https://www.legifrance.gouv.fr/" },
  { code: "GTA_PAUSE_MIN", nom: "Durée minimale de la pause", valeur: 20, unite: "min", origine: "legal", reference: "Code du travail, art. L3121-16 (à vérifier)", url: "https://www.legifrance.gouv.fr/" },
  { code: "GTA_NUIT_DEBUT", nom: "Début de la période de nuit", valeur: 21, unite: "heure", origine: "legal", reference: "Code du travail, art. L3122-2, à défaut d'accord (à vérifier)" },
  { code: "GTA_NUIT_FIN", nom: "Fin de la période de nuit", valeur: 6, unite: "heure", origine: "legal", reference: "Code du travail, art. L3122-2, à défaut d'accord (à vérifier)" },
  { code: "GTA_SEUIL_HS", nom: "Seuil de déclenchement des heures supplémentaires", valeur: 35, unite: "h/semaine", origine: "legal", reference: "Code du travail, art. L3121-27 (à vérifier)" },
  { code: "GTA_HS25_PLAFOND", nom: "Heures supplémentaires majorées à 25 % (par semaine)", valeur: 8, unite: "h/semaine", origine: "legal", reference: "Code du travail, art. L3121-36, à défaut d'accord (à vérifier)" },
  { code: "GTA_HC10_PLAFOND", nom: "Heures complémentaires majorées à 10 % (part du contrat)", valeur: 10, unite: "%", origine: "legal", reference: "Code du travail, art. L3123-29 (à vérifier)" },
  { code: "GTA_TOLERANCE_RETARD", nom: "Tolérance de retard", valeur: 5, unite: "min", origine: "employeur", reference: "Paramétrage de démonstration (fictif)" },
  { code: "GTA_TOLERANCE_DEPART", nom: "Tolérance de départ anticipé ou de dépassement", valeur: 5, unite: "min", origine: "employeur", reference: "Paramétrage de démonstration (fictif)" },
  { code: "GTA_ARRONDI", nom: "Arrondi du temps validé", valeur: 5, unite: "min", origine: "employeur", reference: "Paramétrage de démonstration (fictif)" },
  { code: "GTA_ECRETAGE_ARRIVEE", nom: "Écrêtage des arrivées anticipées (1 = oui)", valeur: 1, unite: "booléen", origine: "employeur", reference: "Paramétrage de démonstration (fictif)" },
  { code: "GTA_MAJ_NUIT", nom: "Majoration des heures de nuit", valeur: 20, unite: "%", origine: "idcc", reference: "IDCC 2216 (valeur fictive, à vérifier)" },
  { code: "GTA_MAJ_DIMANCHE", nom: "Majoration des heures du dimanche", valeur: 30, unite: "%", origine: "idcc", reference: "IDCC 2216 (valeur fictive, à vérifier)" },
  { code: "GTA_MAJ_FERIE", nom: "Majoration des heures de jour férié", valeur: 100, unite: "%", origine: "idcc", reference: "IDCC 2216 (valeur fictive, à vérifier)" },
  { code: "GTA_INDEMNITE_REPAS", nom: "Indemnité de repas", valeur: 4, unite: "EUR", origine: "employeur", reference: "Paramétrage de démonstration (fictif)" },
  { code: "GTA_PANIER", nom: "Prime de panier", valeur: 7, unite: "EUR", origine: "employeur", reference: "Paramétrage de démonstration (fictif)" },
  { code: "GTA_PRIME_ASTREINTE", nom: "Prime d'astreinte (par astreinte)", valeur: 25, unite: "EUR", origine: "employeur", reference: "Paramétrage de démonstration (fictif)" },
];
export type ValeurRegle = { valeur: number; source: string; fictive: boolean; conflit: boolean };
export type ReglesGta = Record<CodeRegleGta, ValeurRegle>;

/** Valeurs retenues pour une date et une classification (règle la plus prioritaire ; conflit signalé, jamais tranché silencieusement). */
export function reglesGta(regles: Regle[], date: string, classification: string): ReglesGta {
  const r = {} as ReglesGta;
  for (const d of REGLES_GTA_DEMO) {
    const x = regleRetenue(regles, d.code, date, classification);
    r[d.code] = x && x.regle.valeur !== null
      ? { valeur: x.regle.valeur, source: `${x.regle.reference} (v${x.regle.version})`, fictive: x.regle.fictive, conflit: x.conflit.length > 0 }
      : { valeur: d.valeur, source: `Valeur par défaut du prototype : ${d.reference}`, fictive: true, conflit: false };
  }
  return r;
}

// ───────────── Catalogue des variables GTA et correspondance avec la paie ─────────────
export type FamilleVar = "temps" | "prime" | "activite";
export type CibledePaie = { cible: "hs25" | "hs50" | "hc10" | "hc25" | "absNonRem" } | { cible: "ligne"; nature: "gain_soumis" | "gain_non_soumis" | "retenue_brute"; valorisation: "heures_taux_horaire" | "heures_majoration" | "nombre_parametre" | "montant"; regle?: CodeRegleGta } | null;
export type DefVariable = { code: string; libelle: string; famille: FamilleVar; unite: "h" | "j" | "nb" | "EUR"; paie: CibledePaie; rubrique: string; signe?: boolean };
export const VARIABLES_GTA: DefVariable[] = [
  { code: "HS25", libelle: "Heures supplémentaires à 25 %", famille: "temps", unite: "h", paie: { cible: "hs25" }, rubrique: "HS25" },
  { code: "HS50", libelle: "Heures supplémentaires à 50 %", famille: "temps", unite: "h", paie: { cible: "hs50" }, rubrique: "HS50" },
  { code: "HC10", libelle: "Heures complémentaires à 10 %", famille: "temps", unite: "h", paie: { cible: "hc10" }, rubrique: "HC10" },
  { code: "HC25", libelle: "Heures complémentaires à 25 %", famille: "temps", unite: "h", paie: { cible: "hc25" }, rubrique: "HC25" },
  { code: "NUIT", libelle: "Heures de nuit", famille: "temps", unite: "h", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "heures_majoration", regle: "GTA_MAJ_NUIT" }, rubrique: "MAJNUIT" },
  { code: "DIMANCHE", libelle: "Heures du dimanche", famille: "temps", unite: "h", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "heures_majoration", regle: "GTA_MAJ_DIMANCHE" }, rubrique: "MAJDIM" },
  { code: "FERIE", libelle: "Heures de jour férié", famille: "temps", unite: "h", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "heures_majoration", regle: "GTA_MAJ_FERIE" }, rubrique: "MAJFER" },
  { code: "RAPPEL_HEURES", libelle: "Rappel d'heures", famille: "temps", unite: "h", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "heures_taux_horaire" }, rubrique: "RAPHEU" },
  { code: "RETENUE_RETARD", libelle: "Retenue pour retard ou absence en heures", famille: "temps", unite: "h", paie: { cible: "ligne", nature: "retenue_brute", valorisation: "heures_taux_horaire" }, rubrique: "RETHEU" },
  { code: "ABS_NR", libelle: "Absence non rémunérée (jours)", famille: "temps", unite: "j", paie: { cible: "absNonRem" }, rubrique: "ABSNR" },
  { code: "INDEMNITE_REPAS", libelle: "Indemnité de repas", famille: "prime", unite: "nb", paie: { cible: "ligne", nature: "gain_non_soumis", valorisation: "nombre_parametre", regle: "GTA_INDEMNITE_REPAS" }, rubrique: "INDREP" },
  { code: "PANIER", libelle: "Prime de panier", famille: "prime", unite: "nb", paie: { cible: "ligne", nature: "gain_non_soumis", valorisation: "nombre_parametre", regle: "GTA_PANIER" }, rubrique: "PANIER" },
  { code: "ASTREINTE", libelle: "Astreinte", famille: "prime", unite: "nb", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "nombre_parametre", regle: "GTA_PRIME_ASTREINTE" }, rubrique: "ASTREI" },
  { code: "PRIME_INVENTAIRE", libelle: "Prime d'inventaire", famille: "prime", unite: "EUR", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "montant" }, rubrique: "PRINV" },
  { code: "PRIME_OUVERTURE", libelle: "Prime d'ouverture ou de fermeture", famille: "prime", unite: "EUR", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "montant" }, rubrique: "PROUV" },
  { code: "PRIME_FROID", libelle: "Prime de froid", famille: "prime", unite: "EUR", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "montant" }, rubrique: "PRFROI" },
  { code: "REGULARISATION", libelle: "Régularisation (montant positif ou négatif)", famille: "prime", unite: "EUR", paie: { cible: "ligne", nature: "gain_soumis", valorisation: "montant" }, rubrique: "REGUL", signe: true },
  { code: "FORMATION", libelle: "Temps de formation", famille: "activite", unite: "h", paie: null, rubrique: "" },
  { code: "DELEGATION", libelle: "Heures de délégation", famille: "activite", unite: "h", paie: null, rubrique: "" },
  { code: "INVENTAIRE", libelle: "Temps d'inventaire", famille: "activite", unite: "h", paie: null, rubrique: "" },
  { code: "CAISSE", libelle: "Temps de caisse", famille: "activite", unite: "h", paie: null, rubrique: "" },
  { code: "REUNION", libelle: "Temps de réunion", famille: "activite", unite: "h", paie: null, rubrique: "" },
  { code: "LIVRAISON", libelle: "Temps de livraison ou de réception", famille: "activite", unite: "h", paie: null, rubrique: "" },
  { code: "TELETRAVAIL", libelle: "Télétravail", famille: "activite", unite: "j", paie: null, rubrique: "" },
];
export const varGta = (code: string) => VARIABLES_GTA.find((v) => v.code === code);
export const FAMILLES: Record<FamilleVar, string> = { temps: "Temps de travail", prime: "Primes et indemnités", activite: "Activités (sans incidence sur la paie)" };

// ───────────── Calcul journalier ─────────────
export type PlagePrevue = { debut: string; fin: string; pause: number; activite?: string; rayon?: string; source: "cycle" | "planning" } | null;
export type BadgeageEntree = { id: number; heure: string; sens: "E" | "S"; origine: string };
export type AbsenceJour = { type: string; demi: boolean };
export type Niveau = "information" | "avertissement" | "anomalie" | "majeure" | "bloquante";
export const NIVEAUX: Record<Niveau, string> = { information: "Information", avertissement: "Avertissement", anomalie: "Anomalie", majeure: "Anomalie majeure", bloquante: "Anomalie bloquante" };
export const ORDRE_NIVEAU: Record<Niveau, number> = { information: 0, avertissement: 1, anomalie: 2, majeure: 3, bloquante: 4 };
export type AnomalieGta = { code: string; niveau: Niveau; message: string; detecte: string; attendu: string; action: string; regle?: string };
export type Etape = { titre: string; lignes: string[] };
export type ResultatJournee = {
  date: string; jour: number; dimanche: boolean; ferie: boolean; plage: PlagePrevue;
  theorique: number; presence: number; effectif: number; pauses: number; retard: number; departAnticipe: number; depassement: number; ecrete: number;
  valide: number; paye: number; absence: { type: string; minutes: number } | null; nuit: number; dimancheMin: number; ferieMin: number;
  segments: { debut: number; fin: number }[]; premiereEntree: number | null; derniereSortie: number | null;
  anomalies: AnomalieGta[]; etapes: Etape[]; variables: { code: string; quantite: number }[];
};
export type EntreeJournee = {
  date: string; aujourdhui: string; plage: PlagePrevue; badgeages: BadgeageEntree[]; absences: AbsenceJour[]; ferie: boolean;
  derniereSortieVeille: number | null; // minutes par rapport à 00:00 du jour (négatif = la veille)
  regles: ReglesGta;
};

export const hm = (min: number) => { const s = min < 0 ? "-" : "", m = Math.abs(Math.round(min)); return `${s}${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const horloge = (min: number) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}${min >= 1440 ? " (lendemain)" : min < 0 ? " (veille)" : ""}`; };
const r2 = (x: number) => Math.round(x * 100) / 100;
const PAYEES = new Set(["CP", "RTT", "Autre"]);

/** Minutes d'un intervalle [d, f[ comprises dans la période de nuit [nd h ; nf h[ (sur deux jours au plus). */
export function minutesNuit(d: number, f: number, nd: number, nf: number): number {
  let n = 0;
  for (const base of [-1440, 0, 1440]) {
    // nuit = [base + nd*60 ; base + 1440 + nf*60[ si nd > nf (ex. 21 h → 6 h) ; sinon [base + nd*60 ; base + nf*60[
    const a = base + nd * 60, b = nd > nf ? base + 1440 + nf * 60 : base + nf * 60;
    n += Math.max(0, Math.min(f, b) - Math.max(d, a));
  }
  return n;
}

export function calculerJournee(e: EntreeJournee): ResultatJournee {
  const R = e.regles, v = (c: CodeRegleGta) => R[c].valeur, src = (c: CodeRegleGta) => `${R[c].valeur} ${REGLES_GTA_DEMO.find((x) => x.code === c)!.unite} — ${R[c].source}${R[c].fictive ? " [valeur fictive]" : ""}${R[c].conflit ? " [RÈGLES CONCURRENTES : validation requise]" : ""}`;
  const dow = new Date(e.date + "T00:00:00Z").getUTCDay(), dimanche = dow === 0;
  const anomalies: AnomalieGta[] = [], etapes: Etape[] = [];
  const an = (code: string, niveau: Niveau, message: string, detecte = "", attendu = "", action = "", regle?: CodeRegleGta) => anomalies.push({ code, niveau, message, detecte, attendu, action, regle: regle ? R[regle].source : undefined });

  // 1. Données d'entrée
  const p = e.plage;
  let pd = 0, pf = 0;
  if (p) { pd = enMinutes(p.debut); pf = enMinutes(p.fin); if (pf <= pd) pf += 1440; }
  const theorique = p ? Math.max(0, pf - pd - p.pause) : 0;
  etapes.push({ titre: "1. Données d'entrée", lignes: [
    `Journée du ${e.date.split("-").reverse().join("/")}${dimanche ? " (dimanche)" : ""}${e.ferie ? " (jour férié)" : ""}`,
    p ? `Planning prévu (${p.source === "cycle" ? "cycle horaire" : "planning ponctuel"}) : ${p.debut} – ${p.fin}, pause ${p.pause} min, soit ${hm(theorique)} théoriques${p.activite ? `, activité ${p.activite}` : ""}${p.rayon ? `, rayon ${p.rayon}` : ""}` : "Planning prévu : repos",
    e.badgeages.length ? `Badgeages : ${e.badgeages.map((b) => `${b.sens === "E" ? "entrée" : "sortie"} ${b.heure} (${b.origine})`).join(", ")}` : "Aucun badgeage",
    e.absences.length ? `Absences validées : ${e.absences.map((a) => a.type + (a.demi ? " (demi-journée)" : "")).join(", ")}` : "Aucune absence validée",
    e.derniereSortieVeille !== null ? `Dernière sortie de la veille : ${horloge(e.derniereSortieVeille)}` : "Pas de travail la veille",
  ] });
  etapes.push({ titre: "2. Règles appliquées", lignes: (["GTA_TOLERANCE_RETARD", "GTA_TOLERANCE_DEPART", "GTA_ECRETAGE_ARRIVEE", "GTA_ARRONDI", "GTA_PAUSE_SEUIL", "GTA_PAUSE_MIN", "GTA_DUREE_MAX_JOUR", "GTA_AMPLITUDE_MAX", "GTA_REPOS_QUOTIDIEN", "GTA_NUIT_DEBUT", "GTA_NUIT_FIN"] as CodeRegleGta[]).map((c) => `${REGLES_GTA_DEMO.find((x) => x.code === c)!.nom} : ${src(c)}`) });
  for (const c of Object.keys(R) as CodeRegleGta[]) if (R[c].conflit) an("REGLES_CONFLIT", "avertissement", `Règles concurrentes pour ${c} : la plus prioritaire est appliquée, validation humaine demandée.`, R[c].source, "1 règle", "Faire arbitrer le référentiel des règles");

  // 2. Mise en ordre des mouvements (nuit : une heure antérieure à la première entrée est lue le lendemain)
  const futur = e.date > e.aujourdhui;
  if (futur && e.badgeages.length) an("BADGEAGE_FUTUR", "bloquante", "Badgeage sur une date future.", e.date, `≤ ${e.aujourdhui}`, "Supprimer ou corriger la date du mouvement");
  // Repère : début prévu moins 6 h (poste de nuit) ; sans planning, la première entrée.
  const premierE = e.badgeages.filter((b) => b.sens === "E").map((b) => enMinutes(b.heure)).sort((a, b) => a - b)[0];
  const repere = p ? pd - 360 : premierE;
  const ev = e.badgeages.map((b) => { let m = enMinutes(b.heure); if (repere !== undefined && m < repere) m += 1440; return { ...b, m }; }).sort((a, b) => a.m - b.m || (a.sens === "E" ? -1 : 1));
  const vus = new Set<string>(), segments: { debut: number; fin: number }[] = [];
  let ouvert: number | null = null;
  for (const b of ev) {
    const k = `${b.m}|${b.sens}`;
    if (vus.has(k)) { an("DOUBLE_BADGEAGE", "avertissement", `Badgeage en double : ${b.sens === "E" ? "entrée" : "sortie"} à ${b.heure}.`, b.heure, "1 badgeage", "Supprimer le doublon"); continue; }
    vus.add(k);
    if (b.sens === "E") { if (ouvert !== null) an("DOUBLE_ENTREE", "anomalie", `Deux entrées sans sortie (${horloge(ouvert)} puis ${b.heure}) : la seconde est ignorée.`, b.heure, "une sortie entre deux entrées", "Ajouter la sortie manquante ou supprimer l'entrée"); else ouvert = b.m; }
    else if (ouvert === null) an("SORTIE_SANS_ENTREE", "majeure", `Sortie à ${b.heure} sans entrée.`, b.heure, "une entrée avant", "Ajouter l'entrée manquante ou supprimer la sortie");
    else { segments.push({ debut: ouvert, fin: b.m }); ouvert = null; }
  }
  if (ouvert !== null) an("SORTIE_MANQUANTE", "bloquante", `Entrée à ${horloge(ouvert)} sans sortie : badgeage incomplet.`, horloge(ouvert), "une sortie", "Ajouter la sortie (avec motif)");
  const brut = segments.reduce((s, x) => s + x.fin - x.debut, 0);
  const premiere = segments[0]?.debut ?? null, derniere = segments.length ? segments[segments.length - 1].fin : null;
  const presence = premiere !== null && derniere !== null ? derniere - premiere : 0;
  const pausesBadgees = presence - brut;
  const plusLonguePause = segments.slice(1).reduce((m, s, i) => Math.max(m, s.debut - segments[i].fin), 0);

  // 3. Absences
  const abs = e.absences.find((a) => !a.demi) ?? e.absences[0] ?? null;
  const absMin = abs && p ? (abs.demi ? Math.round(theorique / 2) : theorique) : 0;
  if (abs && segments.length && !abs.demi) an("BADGEAGE_PENDANT_ABSENCE", "anomalie", `Présence badgée pendant une absence validée (${abs.type}).`, hm(brut), "aucune présence", "Annuler l'absence ou supprimer les badgeages");
  if (p && !segments.length && !abs && !futur && e.date <= e.aujourdhui) an("JOURNEE_SANS_BADGEAGE", "majeure", "Journée planifiée sans badgeage ni absence.", "aucun badgeage", `${p.debut} – ${p.fin}`, "Saisir les badgeages, une absence ou une régularisation");
  if (!p && segments.length) an("TRAVAIL_HORS_PLANNING", "anomalie", "Présence badgée un jour de repos planifié.", hm(brut), "repos", "Valider le travail (dépassement autorisé) ou corriger le planning");

  // 4. Retard, départ anticipé, écrêtage, dépassement
  let retard = 0, depart = 0, ecrete = 0, depassement = 0;
  const lignesEcarts: string[] = [];
  if (p && premiere !== null && derniere !== null) {
    const ecart = premiere - pd;
    if (ecart > v("GTA_TOLERANCE_RETARD")) { retard = ecart; an("RETARD", "avertissement", `Arrivée à ${horloge(premiere)} au lieu de ${p.debut}.`, hm(ecart), `≤ ${v("GTA_TOLERANCE_RETARD")} min`, "Justifier ou saisir une retenue", "GTA_TOLERANCE_RETARD"); }
    else if (ecart < 0 && v("GTA_ECRETAGE_ARRIVEE") >= 1) { ecrete += -ecart; lignesEcarts.push(`Arrivée anticipée de ${hm(-ecart)} écrêtée (non comptée)`); }
    const fin = pf - derniere;
    if (fin > v("GTA_TOLERANCE_DEPART")) { depart = fin; an("DEPART_ANTICIPE", "avertissement", `Départ à ${horloge(derniere)} au lieu de ${p.fin}.`, hm(fin), `≤ ${v("GTA_TOLERANCE_DEPART")} min`, "Justifier ou saisir une retenue", "GTA_TOLERANCE_DEPART"); }
    else if (-fin > v("GTA_TOLERANCE_DEPART")) { depassement = -fin; an("DEPASSEMENT", "information", `Départ à ${horloge(derniere)}, après la fin prévue (${p.fin}).`, hm(-fin), `≤ ${v("GTA_TOLERANCE_DEPART")} min`, "Vérifier que le dépassement est autorisé", "GTA_TOLERANCE_DEPART"); }
    else if (fin < 0) { ecrete += -fin; lignesEcarts.push(`Dépassement de ${hm(-fin)} dans la tolérance : écrêté`); }
    if (retard) lignesEcarts.push(`Retard : ${hm(retard)}`);
    if (depart) lignesEcarts.push(`Départ anticipé : ${hm(depart)}`);
    if (depassement) lignesEcarts.push(`Dépassement compté : ${hm(depassement)}`);
  }

  // 5. Pauses
  let pauseDeduite = 0;
  const seuil = v("GTA_PAUSE_SEUIL") * 60, pmin = v("GTA_PAUSE_MIN");
  if (brut > seuil) {
    if (segments.length < 2 && p && p.pause > 0) { pauseDeduite = p.pause; an("PAUSE_NON_BADGEE", "avertissement", `Pause non badgée : la pause prévue (${p.pause} min) est déduite.`, "aucune pause badgée", `${p.pause} min`, "Faire badger les pauses", "GTA_PAUSE_MIN"); }
    else if (plusLonguePause < pmin && pauseDeduite + plusLonguePause < pmin) an("PAUSE_INSUFFISANTE", "majeure", `Pause insuffisante pour ${hm(brut)} de travail.`, `${plusLonguePause} min`, `≥ ${pmin} min`, "Vérifier les badgeages et l'organisation du travail", "GTA_PAUSE_MIN");
  }

  // 6. Temps effectif, arrondi, temps validé et payé
  const effectif = Math.max(0, brut - pauseDeduite - ecrete);
  const pas = Math.max(1, v("GTA_ARRONDI"));
  const valide = Math.round(effectif / pas) * pas;
  const paye = valide + (abs && PAYEES.has(abs.type) ? absMin : 0);

  // 7. Contrôles réglementaires
  if (effectif > v("GTA_DUREE_MAX_JOUR") * 60) an("DUREE_JOUR", "majeure", "Durée quotidienne maximale dépassée.", hm(effectif), `≤ ${v("GTA_DUREE_MAX_JOUR")} h`, "Vérifier l'autorisation de dépassement", "GTA_DUREE_MAX_JOUR");
  if (presence > v("GTA_AMPLITUDE_MAX") * 60) an("AMPLITUDE", "majeure", "Amplitude journalière excessive.", hm(presence), `≤ ${v("GTA_AMPLITUDE_MAX")} h`, "Revoir l'organisation des horaires", "GTA_AMPLITUDE_MAX");
  if (premiere !== null && e.derniereSortieVeille !== null) {
    const repos = premiere - e.derniereSortieVeille;
    if (repos < v("GTA_REPOS_QUOTIDIEN") * 60) an("REPOS_INSUFFISANT", "majeure", "Repos quotidien insuffisant depuis la veille.", hm(repos), `≥ ${v("GTA_REPOS_QUOTIDIEN")} h`, "Décaler l'horaire ou accorder un repos compensateur", "GTA_REPOS_QUOTIDIEN");
  }
  // 8. Nuit, dimanche, férié (sur le temps travaillé réel, segments écrêtés au planning si écrêtage)
  const nuit = segments.reduce((s, x) => s + minutesNuit(x.debut, x.fin, v("GTA_NUIT_DEBUT"), v("GTA_NUIT_FIN")), 0);
  const dimancheMin = dimanche ? valide : 0, ferieMin = e.ferie ? valide : 0;

  etapes.push({ titre: "3. Arrondis et écrêtages", lignes: [...lignesEcarts, pauseDeduite ? `Pause prévue déduite : ${pauseDeduite} min` : "Pause badgée : " + hm(pausesBadgees), `Temps effectif ${hm(effectif)} arrondi au pas de ${pas} min : ${hm(valide)}`] });
  etapes.push({ titre: "4. Résultats intermédiaires", lignes: [
    `Segments travaillés : ${segments.map((s) => `${horloge(s.debut)} → ${horloge(s.fin)}`).join(", ") || "aucun"}`,
    `Présence (première entrée → dernière sortie) : ${hm(presence)} ; temps badgé : ${hm(brut)} ; pauses : ${hm(pausesBadgees)}`,
    `Temps théorique : ${hm(theorique)} ; écart réalisé - théorique : ${hm(valide - theorique)}`,
    `Heures de nuit : ${hm(nuit)} ; dimanche : ${hm(dimancheMin)} ; férié : ${hm(ferieMin)}`,
    abs ? `Absence ${abs.type} : ${hm(absMin)} ${PAYEES.has(abs.type) ? "(payée)" : "(non payée par la GTA, traitée en paie)"}` : "Pas d'absence",
  ] });
  etapes.push({ titre: "5. Résultat final", lignes: [`Temps validé : ${hm(valide)}`, `Temps payé : ${hm(paye)}`, "Les heures supplémentaires et complémentaires se calculent à la semaine (voir les compteurs)."] });
  const variables: { code: string; quantite: number }[] = [];
  if (nuit) variables.push({ code: "NUIT", quantite: r2(nuit / 60) });
  if (dimancheMin) variables.push({ code: "DIMANCHE", quantite: r2(dimancheMin / 60) });
  if (ferieMin) variables.push({ code: "FERIE", quantite: r2(ferieMin / 60) });
  etapes.push({ titre: "6. Variables générées", lignes: variables.length ? variables.map((x) => `${varGta(x.code)!.libelle} : ${x.quantite.toLocaleString("fr-FR")} h`) : ["Aucune variable journalière (hors heures supplémentaires hebdomadaires)"] });
  anomalies.sort((a, b) => ORDRE_NIVEAU[b.niveau] - ORDRE_NIVEAU[a.niveau]);
  etapes.push({ titre: "7. Anomalies détectées", lignes: anomalies.length ? anomalies.map((x) => `${NIVEAUX[x.niveau]} : ${x.message}`) : ["Aucune anomalie"] });
  return {
    date: e.date, jour: dow, dimanche, ferie: e.ferie, plage: p, theorique, presence, effectif, pauses: pausesBadgees + pauseDeduite, retard, departAnticipe: depart, depassement, ecrete,
    valide, paye, absence: abs ? { type: abs.type, minutes: absMin } : null, nuit, dimancheMin, ferieMin, segments, premiereEntree: premiere, derniereSortie: derniere, anomalies, etapes, variables,
  };
}

// ───────────── Semaine : heures supplémentaires et complémentaires ─────────────
export type ResultatSemaine = { debut: string; fin: string; valide: number; paye: number; contrat: number; hs25: number; hs50: number; hc10: number; hc25: number; anomalies: AnomalieGta[] };
/**
 * Semaine civile (lundi → dimanche). Temps plein : heures au-delà du seuil (GTA_SEUIL_HS), à 25 % jusqu'au plafond puis à 50 %.
 * Temps partiel : heures au-delà de la durée contractuelle, à 10 % jusqu'au plafond (part du contrat) puis à 25 %.
 * Les absences payées ne sont pas du travail effectif : elles ne génèrent pas d'heures supplémentaires.
 */
export function calculerSemaine(jours: ResultatJournee[], tauxTemps: number, R: ReglesGta): ResultatSemaine {
  const valide = jours.reduce((s, j) => s + j.valide, 0), paye = jours.reduce((s, j) => s + j.paye, 0);
  const seuil = R.GTA_SEUIL_HS.valeur * 60, contrat = Math.round(seuil * Math.min(1, tauxTemps));
  const anomalies: AnomalieGta[] = [];
  let hs25 = 0, hs50 = 0, hc10 = 0, hc25 = 0;
  if (tauxTemps >= 1) {
    const hs = Math.max(0, valide - seuil);
    hs25 = Math.min(hs, R.GTA_HS25_PLAFOND.valeur * 60); hs50 = hs - hs25;
  } else {
    const hc = Math.max(0, valide - contrat);
    hc10 = Math.min(hc, Math.round(contrat * R.GTA_HC10_PLAFOND.valeur / 100)); hc25 = hc - hc10;
    if (valide >= seuil) anomalies.push({ code: "HC_DUREE_LEGALE", niveau: "majeure", message: "Temps partiel : la durée travaillée atteint la durée légale (risque de requalification).", detecte: hm(valide), attendu: `< ${hm(seuil)}`, action: "Réduire les heures complémentaires", regle: R.GTA_SEUIL_HS.source });
  }
  if (valide > R.GTA_DUREE_MAX_SEMAINE.valeur * 60) anomalies.push({ code: "DUREE_SEMAINE", niveau: "majeure", message: "Durée hebdomadaire maximale dépassée.", detecte: hm(valide), attendu: `≤ ${R.GTA_DUREE_MAX_SEMAINE.valeur} h`, action: "Vérifier les heures de la semaine", regle: R.GTA_DUREE_MAX_SEMAINE.source });
  return { debut: jours[0]?.date ?? "", fin: jours[jours.length - 1]?.date ?? "", valide, paye, contrat, hs25, hs50, hc10, hc25, anomalies };
}

/** Lundi de la semaine d'une date. */
export const lundi = (iso: string) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

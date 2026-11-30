import { ajouterJours, ageEnAnnees, ancienneteEnMois, compterJoursOuvres, joursOuvresDansBornes } from "./gta";

/** Calculs du tableau de bord direction : fonctions pures, testables sans base de données. */
export const MOTIFS_SORTIE = ["Démission", "Fin de CDD", "Rupture anticipée du CDD", "Fin de stage ou d'alternance", "Fin de période d'essai", "Rupture conventionnelle", "Licenciement", "Licenciement économique", "Retraite", "Mutation", "Autre"] as const;

/**
 * Lot 82 : motifs de sortie compatibles avec le type de contrat. Démission, rupture conventionnelle, licenciement et retraite
 * concernent le CDI ; un CDD se termine à son terme ou par une rupture anticipée dans les seuls cas prévus (art. L1243-1 et L1243-2).
 */
export function motifsCompatibles(typeContrat: string): string[] {
  if (typeContrat === "CDI") return ["Démission", "Fin de période d'essai", "Rupture conventionnelle", "Licenciement", "Licenciement économique", "Retraite", "Mutation", "Autre"];
  if (typeContrat === "CDD") return ["Fin de CDD", "Rupture anticipée du CDD", "Fin de période d'essai", "Mutation", "Autre"];
  if (typeContrat === "Stage" || typeContrat === "Alternance") return ["Fin de stage ou d'alternance", "Rupture anticipée du CDD", "Fin de période d'essai", "Autre"];
  return ["Autre"];
}
export const TYPES_A_ECHEANCE = ["CDD", "Stage", "Alternance", "Freelance"];
/** Types d'absence comptés dans l'absentéisme : les congés payés et RTT sont des absences prévues, hors absentéisme. */
export const TYPES_ABSENTEISME = ["Maladie", "Absence non rémunérée", "Autre"];

export type Fiche = {
  id: number; codeService: string; typeContrat: string; dateEmbauche: string; dateNaissance: string;
  dateSortie: string | null; dateFinContrat: string | null; statut: string; salaireBrut: number; tauxTemps: number;
};
export type AbsenceVue = { idCollaborateur: number; type: string; dateDebut: string; dateFin: string };

/** Date de sortie retenue : sortie déclarée, sinon fin d'un contrat à échéance déjà atteinte. null = toujours présent. */
export function sortieEffective(f: Fiche, ref: string): string | null {
  if (f.dateSortie) return f.dateSortie;
  if (f.statut === "sorti") return "0000-00-00"; // sorti sans date connue : exclu de tous les calculs
  if (f.dateFinContrat && TYPES_A_ECHEANCE.includes(f.typeContrat) && f.dateFinContrat <= ref) return f.dateFinContrat;
  return null;
}
export const presentLe = (f: Fiche, d: string, ref: string) => {
  const s = sortieEffective(f, ref);
  return f.dateEmbauche <= d && (s === null || s > d);
};

export const finDeMois = (annee: number, mois: number) => { const d = new Date(Date.UTC(annee, mois, 0)); return d.toISOString().slice(0, 10); };
const debutDeMois = (annee: number, mois: number) => `${annee}-${String(mois).padStart(2, "0")}-01`;
export const cleMois = (annee: number, mois: number) => `${annee}-${String(mois).padStart(2, "0")}`;
export const LIBELLE_MOIS_COURT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** Les n derniers mois, jusqu'au mois de la date de référence incluse. */
export function derniersMois(ref: string, n = 12): { annee: number; mois: number }[] {
  const a = Number(ref.slice(0, 4)), m = Number(ref.slice(5, 7));
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const t = a * 12 + (m - 1) - i; out.push({ annee: Math.floor(t / 12), mois: (t % 12) + 1 }); }
  return out;
}

const arrondi = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const pct = (num: number, den: number) => (den > 0 ? arrondi((num / den) * 100) : 0);

export type PointMois = { cle: string; libelle: string; effectif: number; entrees: number; sorties: number; jourAbsence: number; joursTheoriques: number; absenteisme: number; masse: number };

export function calculerPilotage(fiches: Fiche[], absences: AbsenceVue[], ref: string, tauxPatronal = 42) {
  const mois = derniersMois(ref, 12);
  const idsAbs = new Map<number, AbsenceVue[]>();
  for (const a of absences) if (TYPES_ABSENTEISME.includes(a.type)) idsAbs.set(a.idCollaborateur, [...(idsAbs.get(a.idCollaborateur) ?? []), a]);

  const serie: PointMois[] = mois.map(({ annee, mois: m }) => {
    const debut = debutDeMois(annee, m), fin = finDeMois(annee, m);
    const finRetenue = fin > ref ? ref : fin;
    const presents = fiches.filter((f) => presentLe(f, finRetenue, ref));
    const entrees = fiches.filter((f) => f.dateEmbauche >= debut && f.dateEmbauche <= finRetenue && sortieEffective(f, ref) !== "0000-00-00").length;
    const sorties = fiches.filter((f) => { const s = sortieEffective(f, ref); return s !== null && s !== "0000-00-00" && s >= debut && s <= finRetenue; }).length;
    const joursMois = compterJoursOuvres(debut, finRetenue);
    let abs = 0;
    for (const f of presents) for (const a of idsAbs.get(f.id) ?? []) abs += joursOuvresDansBornes(a.dateDebut, a.dateFin, debut, finRetenue);
    const theorique = presents.reduce((s, f) => s + f.tauxTemps, 0) * joursMois;
    const masse = presents.reduce((s, f) => s + f.salaireBrut * f.tauxTemps, 0);
    return { cle: cleMois(annee, m), libelle: LIBELLE_MOIS_COURT[m - 1], effectif: presents.length, entrees, sorties, jourAbsence: abs, joursTheoriques: theorique, absenteisme: pct(abs, theorique), masse: Math.round(masse) };
  });

  const actifs = fiches.filter((f) => presentLe(f, ref, ref));
  const il_y_a_un_an = ajouterJours(ref, -365);
  const effectifAvant = fiches.filter((f) => presentLe(f, il_y_a_un_an, ref)).length;
  const effectifMoyen = serie.reduce((s, p) => s + p.effectif, 0) / serie.length;
  const entrees = serie.reduce((s, p) => s + p.entrees, 0), sorties = serie.reduce((s, p) => s + p.sorties, 0);
  const absJours = serie.reduce((s, p) => s + p.jourAbsence, 0), absTheo = serie.reduce((s, p) => s + p.joursTheoriques, 0);

  const groupe = (cle: (f: Fiche) => string) => {
    const m = new Map<string, Fiche[]>();
    for (const f of actifs) m.set(cle(f), [...(m.get(cle(f)) ?? []), f]);
    return [...m].map(([k, l]) => ({ cle: k, n: l.length, masse: Math.round(l.reduce((s, f) => s + f.salaireBrut * f.tauxTemps, 0)), age: arrondi(l.reduce((s, f) => s + ageEnAnnees(f.dateNaissance, ref), 0) / l.length), anciennete: arrondi(l.reduce((s, f) => s + ancienneteEnMois(f.dateEmbauche, ref), 0) / l.length / 12) })).sort((a, b) => b.n - a.n);
  };
  const parService = groupe((f) => f.codeService);
  // absentéisme et départs par service (12 mois)
  const debut12 = ajouterJours(ref, -364);
  const detailService = parService.map((g) => {
    const fs = fiches.filter((f) => f.codeService === g.cle);
    let abs = 0;
    for (const f of fs) for (const a of idsAbs.get(f.id) ?? []) abs += joursOuvresDansBornes(a.dateDebut, a.dateFin, debut12, ref);
    const theo = actifs.filter((f) => f.codeService === g.cle).reduce((s, f) => s + f.tauxTemps, 0) * compterJoursOuvres(debut12, ref);
    const dep = fs.filter((f) => { const s = sortieEffective(f, ref); return s !== null && s !== "0000-00-00" && s >= debut12 && s <= ref; }).length;
    return { ...g, absenteisme: pct(abs, theo), departs: dep, tauxDeparts: pct(dep, g.n + dep / 2) };
  });

  const masse = actifs.reduce((s, f) => s + f.salaireBrut * f.tauxTemps, 0);
  return {
    ref, serie,
    effectif: actifs.length, effectifIlYAUnAn: effectifAvant, variationEffectif: effectifAvant ? arrondi(((actifs.length - effectifAvant) / effectifAvant) * 100) : null,
    entrees12: entrees, sorties12: sorties,
    turnover: pct((entrees + sorties) / 2, effectifMoyen),
    tauxDeparts: pct(sorties, effectifMoyen),
    absenteisme: pct(absJours, absTheo), joursAbsence: Math.round(absJours),
    masseBrute: Math.round(masse), coutEmployeur: Math.round(masse * (1 + tauxPatronal / 100)), salaireMoyen: actifs.length ? Math.round(masse / actifs.length) : 0,
    ageMoyen: actifs.length ? arrondi(actifs.reduce((s, f) => s + ageEnAnnees(f.dateNaissance, ref), 0) / actifs.length) : 0,
    ancienneteMoyenne: actifs.length ? arrondi(actifs.reduce((s, f) => s + ancienneteEnMois(f.dateEmbauche, ref), 0) / actifs.length / 12) : 0,
    contratsEchus: fiches.filter((f) => f.statut !== "sorti" && !f.dateSortie && sortieEffective(f, ref) !== null).length,
    finsContrat60j: actifs.filter((f) => f.dateFinContrat && f.dateFinContrat > ref && f.dateFinContrat <= ajouterJours(ref, 60)).length,
    parService: detailService,
    parContrat: groupe((f) => f.typeContrat),
  };
}
export type Pilotage = ReturnType<typeof calculerPilotage>;

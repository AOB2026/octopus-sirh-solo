import { joursFeries } from "./gta";
import { plageDuJour, heuresJour, type Semaine } from "./cycles";

/**
 * Calendrier mensuel du bulletin de paie (lot 33). Fonctions pures.
 * Confidentialité : seule une CATÉGORIE générique d'absence est affichée (jamais de motif ni de détail médical).
 * Gère les demi-journées, les absences en heures et les absences à cheval sur deux mois (découpées au mois du bulletin).
 */

export type CodeJour = "TR" | "RE" | "FER" | "CP" | "RTT" | "MAL" | "AT" | "MAT" | "PAT" | "ABS" | "HC";
export const LEGENDE: Record<CodeJour, string> = {
  TR: "Travaillé", RE: "Repos", FER: "Jour férié", CP: "Congé payé", RTT: "Réduction du temps de travail", MAL: "Absence maladie",
  AT: "Accident du travail", MAT: "Maternité", PAT: "Paternité", ABS: "Autre absence", HC: "Hors contrat (avant l'entrée ou après la sortie)",
};
/** Couleurs choisies pour rester distinguables (contraste suffisant avec le texte foncé) ; le code texte est toujours affiché. */
export const COULEUR: Record<CodeJour, string> = {
  TR: "#e8f1e8", RE: "#f1f1f1", FER: "#e6e0f0", CP: "#d7e8fb", RTT: "#d9f0f0", MAL: "#fde3cf", AT: "#fbd5d5", MAT: "#f9dcef", PAT: "#f9dcef", ABS: "#fff1b8", HC: "#ffffff",
};
export const LETTRES = ["D", "L", "M", "M", "J", "V", "S"] as const;
export type AffichageCalendrier = "toujours" | "si_absence" | "jamais";

/** Catégorie générique à partir d'un type d'absence (GTA ou paie). Tout ce qui n'est pas reconnu devient « ABS ». */
export function categorieAbsence(type: string): CodeJour {
  const t = type.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/^cp$|conge(s)? paye/.test(t)) return "CP";
  if (/rtt|reduction du temps/.test(t)) return "RTT";
  if (/accident|maladie prof|^at$|^mp$/.test(t)) return "AT";
  if (/matern|adoption/.test(t)) return "MAT";
  if (/patern|naissance/.test(t)) return "PAT";
  if (/maladie|arret|^mal$/.test(t)) return "MAL";
  return "ABS";
}

export type AbsenceCal = { type: string; debut: string; fin: string; demi?: "matin" | "apres_midi" | null; heures?: number | null };
export type JourCal = {
  date: string; jour: number; lettre: string; code: CodeJour; libelle: string;
  /** Demi-journée : le code de l'autre moitié (par exemple TR le matin et CP l'après-midi). */
  demi: { matin: CodeJour; apresMidi: CodeJour } | null;
  heuresAbsence: number; // absence en heures sur un jour travaillé
};
export type CalendrierPaie = { annee: number; mois: number; jours: JourCal[]; legende: { code: CodeJour; libelle: string }[]; aAbsence: boolean; affiche: boolean };

const iso = (a: number, m: number, j: number) => `${a}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
export const joursDansMois = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

export type EntreeCal = {
  annee: number; mois: number; absences: AbsenceCal[];
  cycle?: { semaines: Semaine[]; dateDebut: string } | null; // sans cycle : du lundi au vendredi
  dateEntree?: string | null; dateSortie?: string | null;
  affichage?: AffichageCalendrier;
};

export function construireCalendrier(e: EntreeCal): CalendrierPaie {
  const n = joursDansMois(e.annee, e.mois), feries = joursFeries(e.annee);
  const jours: JourCal[] = [];
  for (let j = 1; j <= n; j++) {
    const d = iso(e.annee, e.mois, j), dow = new Date(d + "T00:00:00Z").getUTCDay();
    let base: CodeJour;
    if ((e.dateEntree && d < e.dateEntree) || (e.dateSortie && d > e.dateSortie)) base = "HC";
    else if (feries.has(d)) base = "FER";
    else if (e.cycle && e.cycle.semaines.length) base = heuresJour(plageDuJour(e.cycle, e.cycle.dateDebut, d).plage) > 0 ? "TR" : "RE";
    else base = dow >= 1 && dow <= 5 ? "TR" : "RE";
    let code: CodeJour = base, demi: JourCal["demi"] = null, heuresAbsence = 0;
    if (base === "TR") {
      for (const a of e.absences) {
        if (d < a.debut || d > a.fin) continue;
        const cat = categorieAbsence(a.type);
        if (a.heures && a.heures > 0) { heuresAbsence += a.heures; continue; }
        if (a.demi && a.debut === a.fin) {
          const m: { matin: CodeJour; apresMidi: CodeJour } = demi ?? { matin: "TR", apresMidi: "TR" };
          if (a.demi === "matin") m.matin = cat; else m.apresMidi = cat;
          demi = m;
        } else { code = cat; demi = null; break; }
      }
      if (demi && demi.matin === demi.apresMidi) { code = demi.matin; demi = null; }
      else if (demi) code = demi.matin !== "TR" ? demi.matin : demi.apresMidi;
    }
    const libelle = demi ? `Matin : ${LEGENDE[demi.matin]} ; après-midi : ${LEGENDE[demi.apresMidi]}` : LEGENDE[code] + (heuresAbsence ? ` (absence de ${String(Math.round(heuresAbsence * 100) / 100).replace(".", ",")} h)` : "");
    jours.push({ date: d, jour: j, lettre: LETTRES[dow], code, libelle, demi, heuresAbsence: Math.round(heuresAbsence * 100) / 100 });
  }
  const ABS: CodeJour[] = ["CP", "RTT", "MAL", "AT", "MAT", "PAT", "ABS"];
  const aAbsence = jours.some((x) => ABS.includes(x.code) || x.heuresAbsence > 0 || (x.demi && (ABS.includes(x.demi.matin) || ABS.includes(x.demi.apresMidi))));
  const utilises = new Set<CodeJour>();
  for (const x of jours) { utilises.add(x.code); if (x.demi) { utilises.add(x.demi.matin); utilises.add(x.demi.apresMidi); } if (x.heuresAbsence) utilises.add("ABS"); }
  const ordre = Object.keys(LEGENDE) as CodeJour[];
  const affichage = e.affichage ?? "toujours";
  return {
    annee: e.annee, mois: e.mois, jours, aAbsence,
    legende: ordre.filter((c) => utilises.has(c)).map((code) => ({ code, libelle: LEGENDE[code] })),
    affiche: affichage === "toujours" || (affichage === "si_absence" && aAbsence),
  };
}

/** Résumé chiffré du mois (jours par code ; une demi-journée compte pour 0,5). */
export function compterCodes(c: CalendrierPaie): Partial<Record<CodeJour, number>> {
  const r: Partial<Record<CodeJour, number>> = {};
  const add = (k: CodeJour, v: number) => { r[k] = (r[k] ?? 0) + v; };
  for (const j of c.jours) { if (j.demi) { add(j.demi.matin, 0.5); add(j.demi.apresMidi, 0.5); } else add(j.code, 1); }
  return r;
}

/**
 * Cycles horaires (lot 29) : définition, contrôles légaux et compatibilité avec le contrat. Fonctions pures.
 * Un cycle = 1 à 12 semaines types qui se répètent ; chaque jour est soit un repos (null), soit une plage début-fin avec une pause.
 * Une plage dont la fin est avant le début passe minuit (poste de nuit).
 * Contrôles inspirés du Code du travail (durées maximales, repos, pause) : simulation pédagogique, la convention collective peut prévoir d'autres règles.
 */

export type Plage = { debut: string; fin: string; pause: number } | null;
export type Semaine = Plage[]; // 7 éléments : lundi → dimanche
export type DefCycle = { code: string; libelle: string; description: string; semaines: Semaine[] };

export const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"] as const;
export const JOURS_COURTS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"] as const;
export const SEMAINES_MAX = 12;
export const DUREE_LEGALE = 35;

const r2 = (x: number) => Math.round(x * 100) / 100;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const enMinutes = (h: string) => { const m = HHMM.exec(h); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
export const fmtHeures = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`; };

/** Amplitude d'une plage en minutes (gère le passage de minuit). */
export function amplitude(p: NonNullable<Plage>): number {
  const d = enMinutes(p.debut), f = enMinutes(p.fin);
  return f > d ? f - d : f + 1440 - d;
}
/** Travail effectif d'un jour, en heures. */
export const heuresJour = (p: Plage) => (p ? r2((amplitude(p) - p.pause) / 60) : 0);
export const heuresSemaine = (s: Semaine) => r2(s.reduce((t, p) => t + heuresJour(p), 0));
export const heuresMoyennes = (c: Pick<DefCycle, "semaines">) => (c.semaines.length ? r2(c.semaines.reduce((t, s) => t + heuresSemaine(s), 0) / c.semaines.length) : 0);

/** Minutes travaillées entre 21 h et 6 h (période de nuit légale par défaut). */
export function minutesDeNuit(p: NonNullable<Plage>): number {
  const d = enMinutes(p.debut), a = amplitude(p);
  let n = 0;
  for (let m = d; m < d + a; m++) { const h = m % 1440; if (h >= 21 * 60 || h < 6 * 60) n++; }
  return n;
}

export type Verdict = { erreurs: string[]; alertes: string[] };

/** Contrôles de structure et contrôles légaux d'un cycle. Les erreurs bloquent l'enregistrement ; les alertes informent. */
export function verifierCycle(c: DefCycle): Verdict {
  const erreurs: string[] = [], alertes: string[] = [];
  if (!/^[A-Z0-9][A-Z0-9_-]{1,19}$/.test(c.code)) erreurs.push("Code attendu : 2 à 20 caractères, majuscules, chiffres, tiret ou souligné (exemple : MATIN-35).");
  if (!c.libelle.trim()) erreurs.push("Le libellé est obligatoire.");
  if (c.libelle.length > 80) erreurs.push("Libellé trop long (80 caractères maximum).");
  if (c.semaines.length < 1 || c.semaines.length > SEMAINES_MAX) { erreurs.push(`Un cycle compte de 1 à ${SEMAINES_MAX} semaines.`); return { erreurs, alertes }; }
  const nomJour = (s: number, j: number) => `${JOURS[j].toLowerCase()}${c.semaines.length > 1 ? ` (semaine ${s + 1})` : ""}`;
  for (let s = 0; s < c.semaines.length; s++) {
    if (c.semaines[s].length !== 7) { erreurs.push(`Semaine ${s + 1} : 7 jours attendus.`); return { erreurs, alertes }; }
    for (let j = 0; j < 7; j++) {
      const p = c.semaines[s][j];
      if (!p) continue;
      if (Number.isNaN(enMinutes(p.debut)) || Number.isNaN(enMinutes(p.fin))) { erreurs.push(`Heure invalide le ${nomJour(s, j)} (format attendu : 08:30).`); return { erreurs, alertes }; }
      if (p.debut === p.fin) { erreurs.push(`Le ${nomJour(s, j)} : l'heure de fin est identique à l'heure de début.`); return { erreurs, alertes }; }
      if (!Number.isInteger(p.pause) || p.pause < 0 || p.pause > 240) { erreurs.push(`Pause invalide le ${nomJour(s, j)} (0 à 240 minutes).`); return { erreurs, alertes }; }
      if (p.pause >= amplitude(p)) { erreurs.push(`Le ${nomJour(s, j)} : la pause couvre toute la plage.`); return { erreurs, alertes }; }
    }
  }
  if (!c.semaines.some((s) => s.some(Boolean))) { erreurs.push("Le cycle ne contient aucun jour travaillé."); return { erreurs, alertes }; }

  let dimanche = false, nuit = false;
  const plat: { s: number; j: number; p: Plage }[] = [];
  c.semaines.forEach((sem, s) => sem.forEach((p, j) => plat.push({ s, j, p })));
  for (const { s, j, p } of plat) {
    if (!p) continue;
    const h = heuresJour(p);
    if (h > 10) erreurs.push(`Le ${nomJour(s, j)} : ${fmtHeures(h)} de travail, au-delà de la durée quotidienne maximale de 10 h.`);
    if (amplitude(p) > 13 * 60) erreurs.push(`Le ${nomJour(s, j)} : amplitude de ${fmtHeures(amplitude(p) / 60)}, au-delà de 13 h (repos quotidien de 11 h impossible).`);
    if (h > 6 && p.pause < 20) erreurs.push(`Le ${nomJour(s, j)} : plus de 6 h de travail sans pause d'au moins 20 minutes.`);
    if (j === 6) dimanche = true;
    if (minutesDeNuit(p) > 0) nuit = true;
  }
  // Durées hebdomadaires
  c.semaines.forEach((sem, s) => { const h = heuresSemaine(sem); if (h > 48) erreurs.push(`Semaine ${s + 1} : ${fmtHeures(h)}, au-delà de la durée hebdomadaire maximale de 48 h.`); });
  const moy = heuresMoyennes(c);
  if (moy > 44) erreurs.push(`Moyenne de ${fmtHeures(moy)} par semaine, au-delà du maximum de 44 h en moyenne.`);
  // Repos quotidien de 11 h entre deux jours travaillés consécutifs (le cycle se répète : le dernier jour précède le premier)
  const n = plat.length;
  for (let i = 0; i < n; i++) {
    const a = plat[i], b = plat[(i + 1) % n];
    if (!a.p || !b.p) continue;
    const finA = enMinutes(a.p.debut) + amplitude(a.p); // en minutes depuis 0 h du jour A (peut dépasser 1440)
    const repos = 1440 + enMinutes(b.p.debut) - finA;
    if (repos < 11 * 60) erreurs.push(`Repos de ${fmtHeures(Math.max(repos, 0) / 60)} seulement entre le ${nomJour(a.s, a.j)} et le ${nomJour(b.s, b.j)} : 11 h consécutives sont obligatoires.`);
  }
  // Repos hebdomadaire : jamais plus de 6 jours travaillés consécutifs
  if (plat.every((x) => x.p)) erreurs.push("Aucun jour de repos dans le cycle : un repos hebdomadaire est obligatoire.");
  else {
    let serie = 0, max = 0;
    for (let i = 0; i < 2 * n; i++) { if (plat[i % n].p) { serie++; max = Math.max(max, serie); } else serie = 0; }
    if (max > 6) erreurs.push(`${max} jours travaillés consécutifs : il est interdit de faire travailler plus de 6 jours de suite.`);
  }
  if (dimanche) alertes.push("Travail le dimanche : vérifier la dérogation applicable (commerce alimentaire : jusqu'à 13 h) et les contreparties.");
  if (nuit) alertes.push("Heures entre 21 h et 6 h : travail de nuit, soumis à contreparties et suivi médical adapté.");
  if (moy > DUREE_LEGALE) alertes.push(`Moyenne de ${fmtHeures(moy)} par semaine : les heures au-delà de 35 h donnent lieu à RTT ou à heures supplémentaires.`);
  if (moy < 24) alertes.push(`Moyenne de ${fmtHeures(moy)} par semaine : en dessous de la durée minimale de 24 h du temps partiel (dérogation ou demande écrite du salarié nécessaire).`);
  return { erreurs: [...new Set(erreurs)], alertes };
}

export type ProfilSalarie = { typeContrat: string; tauxTemps: number; dateNaissance: string };
const age = (naissance: string, ref: string) => { const [a, m, j] = naissance.split("-").map(Number), [ra, rm, rj] = ref.split("-").map(Number); return ra - a - (rm < m || (rm === m && rj < j) ? 1 : 0); };

/** Le cycle convient-il à ce salarié à cette date ? (durée du contrat, temps partiel, jeunes travailleurs) */
export function compatibilite(c: Pick<DefCycle, "semaines">, s: ProfilSalarie, dateEffet: string): Verdict {
  const erreurs: string[] = [], alertes: string[] = [];
  if (s.typeContrat === "Freelance") return { erreurs: ["Un prestataire indépendant n'est pas soumis aux cycles horaires de l'entreprise."], alertes };
  const moy = heuresMoyennes(c), contrat = r2(DUREE_LEGALE * s.tauxTemps);
  if (s.tauxTemps < 1) {
    if (Math.abs(moy - contrat) > 0.5) erreurs.push(`Le cycle prévoit ${fmtHeures(moy)} par semaine en moyenne alors que le contrat à temps partiel (${Math.round(s.tauxTemps * 100)} %) est de ${fmtHeures(contrat)} : un avenant au contrat est nécessaire avant de changer la durée du travail.`);
  } else if (moy < DUREE_LEGALE - 0.5) {
    erreurs.push(`Le cycle prévoit ${fmtHeures(moy)} par semaine en moyenne alors que le contrat est à temps plein (35 h) : un passage à temps partiel exige un avenant au contrat.`);
  } else if (moy > DUREE_LEGALE + 0.5) alertes.push(`Cycle à ${fmtHeures(moy)} par semaine : les heures au-delà de 35 h ouvrent droit à RTT ou à majoration.`);
  if (age(s.dateNaissance, dateEffet) < 18) {
    const jours = c.semaines.flat().filter(Boolean) as NonNullable<Plage>[];
    if (jours.some((p) => minutesDeNuit(p) > 0)) erreurs.push("Salarié mineur à la date d'effet : le travail de nuit est interdit.");
    if (jours.some((p) => heuresJour(p) > 8)) erreurs.push("Salarié mineur à la date d'effet : 8 h de travail par jour au maximum.");
    if (c.semaines.some((x) => heuresSemaine(x) > 35)) erreurs.push("Salarié mineur à la date d'effet : 35 h par semaine au maximum.");
  }
  if (s.typeContrat === "Stage" && moy > DUREE_LEGALE + 0.5) erreurs.push("Stagiaire : la présence ne peut pas dépasser la durée légale de 35 h par semaine.");
  return { erreurs, alertes };
}

// ───────────── Calendrier ─────────────
const lundiDe = (iso: string) => { const d = new Date(iso + "T00:00:00Z"); const j = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - j); return d; };
/** Horaire prévu un jour donné pour une affectation commencée à `dateDebut` (la semaine 1 du cycle est celle de la date de début). */
export function plageDuJour(c: Pick<DefCycle, "semaines">, dateDebut: string, jour: string): { semaine: number; plage: Plage } {
  const n = c.semaines.length;
  const ecart = Math.round((lundiDe(jour).getTime() - lundiDe(dateDebut).getTime()) / (7 * 86400000));
  const semaine = ((ecart % n) + n) % n;
  const j = (new Date(jour + "T00:00:00Z").getUTCDay() + 6) % 7;
  return { semaine, plage: c.semaines[semaine][j] };
}
export const libellePlage = (p: Plage) => (p ? `${p.debut.replace(":", " h ")} – ${p.fin.replace(":", " h ")}` : "Repos");

// ───────────── Affectation : règles de date ─────────────
export const RETRO_ROBOT_JOURS = 31;
export const FUTUR_MAX_JOURS = 366;
const ecartJours = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export type ContexteDate = { dateEffet: string; dateRef: string; dateEmbauche: string; dateFin: string | null; parRobot: boolean };
export function verifierDateEffet(x: ContexteDate): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.dateEffet) || Number.isNaN(Date.parse(x.dateEffet))) return "Date d'effet invalide.";
  if (x.dateEffet < x.dateEmbauche) return "La date d'effet est antérieure à la date d'embauche.";
  if (x.dateFin && x.dateEffet > x.dateFin) return "La date d'effet est postérieure à la fin du contrat ou à la sortie.";
  if (ecartJours(x.dateRef, x.dateEffet) > FUTUR_MAX_JOURS) return "La date d'effet est à plus d'un an : demande à présenter plus tard.";
  if (x.parRobot && ecartJours(x.dateEffet, x.dateRef) > RETRO_ROBOT_JOURS) return `Date d'effet rétroactive de plus de ${RETRO_ROBOT_JOURS} jours : le robot ne traite pas ce cas, il doit être examiné par un gestionnaire RH (incidence possible sur des paies validées).`;
  return null;
}

// ───────────── Cycles fournis par défaut ─────────────
const J = (debut: string, fin: string, pause: number): Plage => ({ debut, fin, pause });
const sem = (lv: Plage, sam: Plage = null, dim: Plage = null): Semaine => [lv, lv, lv, lv, lv, sam, dim];
export const CYCLES_DEFAUT: DefCycle[] = [
  { code: "STD-35", libelle: "Standard 35 h (lundi au vendredi)", description: "Horaires de bureau : 9 h – 17 h, 1 h de pause.", semaines: [sem(J("09:00", "17:00", 60))] },
  { code: "BUREAU-39", libelle: "39 h avec RTT", description: "Lundi au jeudi 8 h 30 – 17 h 30, vendredi 8 h 30 – 16 h 30 ; les heures au-delà de 35 h sont compensées en RTT.", semaines: [[J("08:30", "17:30", 60), J("08:30", "17:30", 60), J("08:30", "17:30", 60), J("08:30", "17:30", 60), J("08:30", "16:30", 60), null, null]] },
  { code: "MATIN-35", libelle: "Équipe du matin 35 h", description: "Magasin et logistique : 6 h – 13 h 30, 30 minutes de pause.", semaines: [sem(J("06:00", "13:30", 30))] },
  { code: "APREM-35", libelle: "Équipe d'après-midi 35 h", description: "Magasin et logistique : 13 h – 20 h 30, 30 minutes de pause.", semaines: [sem(J("13:00", "20:30", 30))] },
  { code: "ALTERNE-2S", libelle: "Alternance matin / après-midi (2 semaines)", description: "Semaine 1 du matin, semaine 2 de l'après-midi.", semaines: [sem(J("06:00", "13:30", 30)), sem(J("13:00", "20:30", 30))] },
  { code: "MAGASIN-SAM", libelle: "Magasin avec samedi (2 semaines)", description: "Semaine 1 du mardi au samedi, semaine 2 du lundi au vendredi : un samedi sur deux travaillé.", semaines: [[null, J("09:30", "17:30", 60), J("09:30", "17:30", 60), J("09:30", "17:30", 60), J("09:30", "17:30", 60), J("09:30", "17:30", 60), null], sem(J("09:30", "17:30", 60))] },
  { code: "NUIT-35", libelle: "Équipe de nuit 35 h (logistique)", description: "Du lundi soir au vendredi soir : 21 h – 4 h 30, 30 minutes de pause.", semaines: [sem(J("21:00", "04:30", 30))] },
  { code: "TP80-4J", libelle: "Temps partiel 80 % (4 jours, mercredi libéré)", description: "28 h : lundi, mardi, jeudi, vendredi de 9 h à 17 h.", semaines: [[J("09:00", "17:00", 60), J("09:00", "17:00", 60), null, J("09:00", "17:00", 60), J("09:00", "17:00", 60), null, null]] },
  { code: "TP50-MATIN", libelle: "Temps partiel 50 % (matins)", description: "17 h 30 : du lundi au vendredi de 9 h à 12 h 30.", semaines: [sem(J("09:00", "12:30", 0))] },
];
/** Cycle attribué par défaut selon le contrat (première affectation). */
export const cycleParDefaut = (tauxTemps: number) => (tauxTemps >= 1 ? "STD-35" : Math.abs(tauxTemps - 0.8) < 0.01 ? "TP80-4J" : Math.abs(tauxTemps - 0.5) < 0.01 ? "TP50-MATIN" : null);

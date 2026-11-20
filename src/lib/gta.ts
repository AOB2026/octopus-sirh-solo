/** Règles de calcul de la GTA : jours fériés, jours ouvrés, semaines et mois. Fonctions pures. */

export const TYPES_ABSENCE = ["CP", "RTT", "Congé Compte Épargne Temps", "Maladie", "Congé Événement familial", "Activité syndicale", "Absence non rémunérée", "Autre"] as const;
/** Lot 60 : précisions demandées pour certains types, et pièces justificatives obligatoires. */
export const SOUS_TYPES_ABSENCE: Record<string, readonly string[]> = {
  "Congé Événement familial": ["Mariage / PACS", "Mariage d'un enfant", "Décès d'un proche", "Déménagement", "Naissance", "Adoption", "Maternité", "Paternité / accueil de l'enfant", "Enfant malade", "Solidarité familiale", "Autre"],
  "Activité syndicale": ["Heures de délégation", "Formation syndicale", "Exercice d'un mandat syndical"],
};
export const JUSTIFICATIF_REQUIS: readonly string[] = ["Maladie", "Congé Événement familial"];
export const libelleAbsence = (type: string, sousType?: string | null) => (sousType ? `${type} : ${sousType}` : type);
/** Les absences de démonstration portent un marqueur technique « [démo] » : on l'affiche sous forme d'un commentaire d'exemple. */
const EXEMPLES: Record<string, string[]> = {
  CP: ["Vacances en famille", "Pont du week-end", "Congés d'été", "Voyage prévu de longue date"], RTT: ["Récupération après l'inventaire", "Rendez-vous personnel", "Journée de repos"],
  Maladie: ["Arrêt de travail transmis", "Prolongation d'arrêt"], Autre: ["Déménagement", "Rendez-vous administratif", "Journée enfant malade"],
};
export function commentaireAffiche(c: string | null | undefined, type: string, id: number): string {
  if (!c) return "";
  if (!c.startsWith("[démo]")) return c;
  const reste = c.slice(6).trim();
  if (reste && reste !== "données fictives") return reste;
  const l = EXEMPLES[type] ?? EXEMPLES.Autre;
  return l[id % l.length];
}
export type TypeAbsence = (typeof TYPES_ABSENCE)[number];
export const TYPES_AVEC_SOLDE: TypeAbsence[] = ["CP", "RTT"];
export const STATUTS = ["soumise", "validee", "refusee", "annulee"] as const;
export type Statut = (typeof STATUTS)[number];

const utc = (iso: string) => { const [a, m, j] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, j)); };
const toIso = (d: Date) => d.toISOString().slice(0, 10);

export function ajouterJours(iso: string, n: number): string {
  const d = utc(iso); d.setUTCDate(d.getUTCDate() + n); return toIso(d);
}

/** Dimanche de Pâques (algorithme de Meeus/Jones/Butcher). */
function paques(annee: number): string {
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return toIso(new Date(Date.UTC(annee, mois - 1, jour)));
}

const cacheFeries = new Map<number, Set<string>>();
/** Jours fériés légaux en France métropolitaine (hors règles locales d'Alsace-Moselle). */
export function joursFeries(annee: number): Set<string> {
  const c = cacheFeries.get(annee);
  if (c) return c;
  const p = paques(annee);
  const f = (m: number, j: number) => `${annee}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
  const s = new Set([
    f(1, 1), f(5, 1), f(5, 8), f(7, 14), f(8, 15), f(11, 1), f(11, 11), f(12, 25),
    ajouterJours(p, 1),   // lundi de Pâques
    ajouterJours(p, 39),  // Ascension
    ajouterJours(p, 50),  // lundi de Pentecôte
  ]);
  cacheFeries.set(annee, s);
  return s;
}

export function estJourOuvre(iso: string): boolean {
  const j = utc(iso).getUTCDay();
  return j >= 1 && j <= 5 && !joursFeries(Number(iso.slice(0, 4))).has(iso);
}

/** Nombre de jours ouvrés (lundi au vendredi hors fériés) entre deux dates incluses. */
export function compterJoursOuvres(debut: string, fin: string): number {
  if (fin < debut) return 0;
  let n = 0;
  for (let d = debut; d <= fin; d = ajouterJours(d, 1)) if (estJourOuvre(d)) n++;
  return n;
}

/** Jours ouvrés de [debut, fin] qui tombent aussi dans [borneDebut, borneFin]. */
export function joursOuvresDansBornes(debut: string, fin: string, borneDebut: string, borneFin: string): number {
  const d = debut > borneDebut ? debut : borneDebut;
  const f = fin < borneFin ? fin : borneFin;
  return compterJoursOuvres(d, f);
}

export function chevauche(d1: string, f1: string, d2: string, f2: string): boolean {
  return d1 <= f2 && f1 >= d2;
}

/** Lundi et dimanche de la semaine qui contient la date. */
export function semaineDe(iso: string): { debut: string; fin: string } {
  const j = utc(iso).getUTCDay(); // 0 = dimanche
  const decalage = j === 0 ? 6 : j - 1;
  const debut = ajouterJours(iso, -decalage);
  return { debut, fin: ajouterJours(debut, 6) };
}

export function moisDe(iso: string): { debut: string; fin: string } {
  const [a, m] = iso.split("-").map(Number);
  const dernier = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { debut: `${a}-${mm}-01`, fin: `${a}-${mm}-${String(dernier).padStart(2, "0")}` };
}

/** Aujourd'hui à Paris, au format AAAA-MM-JJ. */
export function aujourdhuiParis(): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function ancienneteEnMois(embauche: string, ref: string): number {
  const [a1, m1, j1] = embauche.split("-").map(Number);
  const [a2, m2, j2] = ref.split("-").map(Number);
  let mois = (a2 - a1) * 12 + (m2 - m1);
  if (j2 < j1) mois--;
  return Math.max(0, mois);
}

export function ageEnAnnees(naissance: string, ref: string): number {
  return Math.floor(ancienneteEnMois(naissance, ref) / 12);
}

export function libelleAnciennete(mois: number): string {
  const a = Math.floor(mois / 12), m = mois % 12;
  const parts = [];
  if (a > 0) parts.push(`${a} an${a > 1 ? "s" : ""}`);
  if (m > 0 || a === 0) parts.push(`${m} mois`);
  return parts.join(" et ");
}

export const frDate = (iso: string | null | undefined) => (iso ? iso.split("-").reverse().join("/") : "—");

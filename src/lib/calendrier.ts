import { ajouterJours, joursFeries } from "./gta";

/** Grille d'un mois (semaines du lundi au dimanche) : fonctions pures, sans base de données. */
export type Jour = { iso: string; dansMois: boolean; weekend: boolean; ferie: boolean };

export function moisValide(m: string | undefined, repli: string): { annee: number; mois: number } {
  const x = /^(\d{4})-(\d{2})$/.exec(m ?? "") ?? /^(\d{4})-(\d{2})/.exec(repli)!;
  let annee = Number(x[1]), mois = Number(x[2]);
  if (mois < 1 || mois > 12 || annee < 2000 || annee > 2100) { annee = Number(repli.slice(0, 4)); mois = Number(repli.slice(5, 7)); }
  return { annee, mois };
}

export const cleMois = (annee: number, mois: number) => `${annee}-${String(mois).padStart(2, "0")}`;
export function moisVoisin(annee: number, mois: number, delta: number) {
  const t = annee * 12 + (mois - 1) + delta;
  return { annee: Math.floor(t / 12), mois: (t % 12) + 1 };
}

export function jourSemaine(iso: string): number { // 0 = lundi … 6 = dimanche
  const [a, m, j] = iso.split("-").map(Number);
  return (new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7;
}

export function grilleMois(annee: number, mois: number): Jour[][] {
  const premier = `${annee}-${String(mois).padStart(2, "0")}-01`;
  const debut = ajouterJours(premier, -jourSemaine(premier));
  const feries = new Set([...joursFeries(annee - 1), ...joursFeries(annee), ...joursFeries(annee + 1)]);
  const semaines: Jour[][] = [];
  let cur = debut;
  do {
    const sem: Jour[] = [];
    for (let i = 0; i < 7; i++) {
      sem.push({ iso: cur, dansMois: Number(cur.slice(5, 7)) === mois, weekend: i >= 5, ferie: feries.has(cur) });
      cur = ajouterJours(cur, 1);
    }
    semaines.push(sem);
  } while (Number(cur.slice(5, 7)) === mois);
  return semaines;
}

export const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

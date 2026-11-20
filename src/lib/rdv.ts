/** Gestionnaire de rendez-vous (lot 57) : constantes, fuseau horaire de Paris, suggestion de créneaux. Fonctions pures. */
import { joursFeries } from "./gta";

export const TYPES_RDV = { rh: "Rendez-vous RH", projet: "Point projet", reunion: "Réunion d'équipe", entretien: "Entretien individuel", autre: "Autre" } as const;
export const MODALITES = { sur_place: "Sur place", visio: "En visio", telephone: "Par téléphone" } as const;
export const STATUTS_RDV = { en_attente: "En attente des réponses", a_valider: "À valider par l'organisateur", confirme: "Confirmé", annule: "Annulé" } as const;
export const STATUTS_PARTICIPANT = { invite: "À répondre", choisi: "Créneau choisi", confirme: "Confirmé", indisponible: "Aucun créneau ne convient" } as const;
export type TypeRdv = keyof typeof TYPES_RDV; export type Modalite = keyof typeof MODALITES;

/** Décalage (minutes) de Paris par rapport à UTC à un instant donné. */
export function decalageParis(d: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - d.getTime()) / 60000;
}
/** « 2026-12-03T14:30 » (heure de Paris) → instant UTC. */
export function depuisHeureParis(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
  const naif = new Date(`${s}:00Z`);
  if (Number.isNaN(naif.getTime())) return null;
  const essai = new Date(naif.getTime() - decalageParis(naif) * 60000);
  return new Date(naif.getTime() - decalageParis(essai) * 60000);
}
/** Instant → « 2026-12-03T14:30 » (heure de Paris). */
export function versHeureParis(d: Date): string {
  return new Date(d.getTime() + decalageParis(d) * 60000).toISOString().slice(0, 16);
}
export const jourParis = (d: Date) => versHeureParis(d).slice(0, 10);
export const heureParis = (d: Date) => versHeureParis(d).slice(11, 16);
export const libelleCreneau = (d: Date, f: Date) => `${d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" })} de ${heureParis(d)} à ${heureParis(f)}`;

/** Lien de visioconférence Jitsi Meet (gratuit, sans compte), imprévisible. */
export function lienJitsi(aleatoire: string): string { return `https://meet.jit.si/Octopus-${aleatoire}`; }
export function lienVisioValide(u: string): boolean {
  try { const x = new URL(u); return x.protocol === "https:" && /(^|\.)(meet\.jit\.si|zoom\.us|teams\.microsoft\.com|teams\.live\.com|meet\.google\.com|whereby\.com)$/.test(x.hostname); } catch { return false; }
}

/**
 * Créneaux libres de l'organisateur : jours ouvrés (hors week-ends, fériés et jours d'absence), plages 9 h-12 h et 14 h-18 h,
 * pas de chevauchement avec ses rendez-vous existants. Renvoie au plus `max` créneaux à partir de `depuis`.
 */
export function suggererCreneaux(depuis: Date, dureeMin: number, occupe: { debut: Date; fin: Date }[], joursAbsent: Set<string>, max = 12, jours = 10, parJour = 3): { debut: Date; fin: Date }[] {
  const out: { debut: Date; fin: Date }[] = [];
  const pas = Math.max(30, Math.ceil(dureeMin / 30) * 30);
  let j = jourParis(new Date(depuis.getTime() + 86400000)); // à partir du lendemain
  for (let n = 0; n < jours * 2 && out.length < max; n++) {
    const d = new Date(`${j}T12:00:00Z`); const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !joursFeries(+j.slice(0, 4)).has(j) && !joursAbsent.has(j)) {
      const libres: { debut: Date; fin: Date }[] = [];
      for (const [h0, h1] of [[9, 12], [14, 18]]) {
        for (let m = h0 * 60; m + dureeMin <= h1 * 60; m += pas) {
          const debut = depuisHeureParis(`${j}T${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`)!;
          const fin = new Date(debut.getTime() + dureeMin * 60000);
          if (!occupe.some((o) => o.debut < fin && debut < o.fin)) libres.push({ debut, fin });
        }
      }
      // au plus `parJour` créneaux par jour, répartis sur la journée
      const k = Math.min(parJour, libres.length);
      for (let i = 0; i < k && out.length < max; i++) out.push(libres[Math.floor((i * libres.length) / k)]);
    }
    j = jourParis(new Date(d.getTime() + 86400000));
  }
  return out;
}

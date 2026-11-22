import { ajouterJours } from "./gta";

/** Calendrier d'équipe unifié : fonctions pures (regroupement par jour, filtres, export iCalendar). */
export const CATEGORIES = ["absence", "formation", "entretien", "recrutement", "evenement_rh", "rendezvous"] as const;
export type Categorie = (typeof CATEGORIES)[number];
export const LIBELLE_CATEGORIE: Record<Categorie, string> = { absence: "Absences", formation: "Formations", entretien: "Entretiens annuels", recrutement: "Recrutement", evenement_rh: "Événements RH", rendezvous: "Rendez-vous" };
/** Précision affichée en infobulle de la légende (lot 67 : libellés courts et harmonisés). */
export const DETAIL_CATEGORIE: Record<Categorie, string> = { absence: "Congés payés, RTT, maladie et autres absences", formation: "Sessions de formation", entretien: "Entretiens annuels et professionnels", recrutement: "Entretiens de recrutement", evenement_rh: "Ancienneté, fins de période d'essai et de contrat", rendezvous: "Mes rendez-vous" };

export type Evenement = {
  categorie: Categorie;
  classe: string;      // classe CSS de couleur
  dateDebut: string;
  dateFin: string;
  texte: string;       // libellé court dans la grille
  detail: string;      // libellé complet (infobulle, agenda, iCalendar)
  attente: boolean;    // en attente de validation ou non confirmé
  heure?: string;      // HH:MM, pour les rendez-vous
  id?: number;         // collaborateur concerné (lien vers son dossier)
  onglet?: string;     // onglet du dossier à ouvrir (lot 49)
  lien?: string;       // lien direct (rendez-vous, lot 57)
};

/** Catégories demandées dans l'URL (« absence,formation ») ; vide ou invalide = toutes. */
export function categoriesDemandees(p: string | undefined): Categorie[] {
  const l = (p ?? "").split(",").filter((x): x is Categorie => (CATEGORIES as readonly string[]).includes(x));
  return l.length ? [...new Set(l)] : [...CATEGORIES];
}

/** Répartit les événements sur chaque jour de la fenêtre [debut, fin]. */
export function parJour(evts: Evenement[], debut: string, fin: string): Map<string, Evenement[]> {
  const m = new Map<string, Evenement[]>();
  for (const e of evts) {
    for (let j = e.dateDebut < debut ? debut : e.dateDebut; j <= (e.dateFin > fin ? fin : e.dateFin); j = ajouterJours(j, 1)) {
      m.set(j, [...(m.get(j) ?? []), e]);
    }
  }
  return m;
}

/** Ordre chronologique stable pour l'agenda (date, heure, libellé). */
export const trier = (evts: Evenement[]) => [...evts].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut) || (a.heure ?? "").localeCompare(b.heure ?? "") || a.detail.localeCompare(b.detail));

const echapper = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const sansTiret = (iso: string) => iso.replace(/-/g, "");

/** Fichier iCalendar (.ics) importable dans Outlook, Google Agenda ou Apple Calendrier. */
export function genererIcs(evts: Evenement[], nom = "Octopus SIRH"): string {
  const l = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Octopus SIRH//FR", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${echapper(nom)}`];
  evts.forEach((e, i) => {
    l.push("BEGIN:VEVENT", `UID:${i}-${sansTiret(e.dateDebut)}-${e.categorie}@octopus-sirh`, `DTSTAMP:${sansTiret(e.dateDebut)}T000000Z`);
    if (e.heure && /^\d{2}:\d{2}$/.test(e.heure)) {
      const h = e.heure.replace(":", "");
      l.push(`DTSTART:${sansTiret(e.dateDebut)}T${h}00`, `DTEND:${sansTiret(e.dateDebut)}T${String(Math.min(23, Number(e.heure.slice(0, 2)) + 1)).padStart(2, "0")}${e.heure.slice(3)}00`);
    } else {
      l.push(`DTSTART;VALUE=DATE:${sansTiret(e.dateDebut)}`, `DTEND;VALUE=DATE:${sansTiret(ajouterJours(e.dateFin, 1))}`);
    }
    l.push(`SUMMARY:${echapper(e.detail)}`, `CATEGORIES:${LIBELLE_CATEGORIE[e.categorie]}`, ...(e.attente ? ["STATUS:TENTATIVE"] : []), "END:VEVENT");
  });
  l.push("END:VCALENDAR");
  return l.join("\r\n") + "\r\n";
}

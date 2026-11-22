/** Module Reporting (lot 59) : catalogue des colonnes, filtres de population, lecture des paramètres. Fonctions pures. */

export type Format = "texte" | "date" | "entier" | "decimal" | "euro";
export type Colonne = { cle: string; libelle: string; groupe: string; format: Format; periode?: boolean; rh?: boolean };

export const GROUPES = ["Identité", "Poste et organisation", "Contrat", "Rémunération", "Temps et congés", "Informations personnelles", "Formation et compétences", "Carrière et entretiens", "Santé et sécurité"] as const;

/** Colonnes disponibles. `periode` : calculée sur la période demandée. `rh` : réservée aux RH (masquée pour un manager). */
export const COLONNES: Colonne[] = [
  { cle: "matricule", libelle: "Matricule", groupe: "Identité", format: "entier" },
  { cle: "nom", libelle: "Nom", groupe: "Identité", format: "texte" },
  { cle: "prenom", libelle: "Prénom", groupe: "Identité", format: "texte" },
  { cle: "email", libelle: "E-mail professionnel", groupe: "Identité", format: "texte" },
  { cle: "date_naissance", libelle: "Date de naissance", groupe: "Identité", format: "date", rh: true },
  { cle: "age", libelle: "Âge", groupe: "Identité", format: "entier", rh: true },
  { cle: "poste", libelle: "Intitulé du poste", groupe: "Poste et organisation", format: "texte" },
  { cle: "service", libelle: "Service", groupe: "Poste et organisation", format: "texte" },
  { cle: "societe", libelle: "Entreprise", groupe: "Poste et organisation", format: "texte" },
  { cle: "etablissement", libelle: "Localisation (établissement)", groupe: "Poste et organisation", format: "texte" },
  { cle: "bu", libelle: "Business unit", groupe: "Poste et organisation", format: "texte" },
  { cle: "csp", libelle: "CSP", groupe: "Poste et organisation", format: "texte" },
  { cle: "classification", libelle: "Classification", groupe: "Poste et organisation", format: "texte" },
  { cle: "manager", libelle: "Manager", groupe: "Poste et organisation", format: "texte" },
  { cle: "profil", libelle: "Profil d'accès", groupe: "Poste et organisation", format: "texte" },
  { cle: "type_contrat", libelle: "Type de contrat", groupe: "Contrat", format: "texte" },
  { cle: "date_embauche", libelle: "Date d'embauche", groupe: "Contrat", format: "date" },
  { cle: "anciennete", libelle: "Ancienneté (années)", groupe: "Contrat", format: "decimal" },
  { cle: "date_fin_contrat", libelle: "Date de fin de contrat", groupe: "Contrat", format: "date" },
  { cle: "temps_travail", libelle: "Temps de travail (%)", groupe: "Contrat", format: "entier" },
  { cle: "statut", libelle: "Statut", groupe: "Contrat", format: "texte" },
  { cle: "date_sortie", libelle: "Date de sortie", groupe: "Contrat", format: "date" },
  { cle: "motif_sortie", libelle: "Motif de sortie", groupe: "Contrat", format: "texte" },
  { cle: "salaire_mensuel", libelle: "Salaire mensuel brut", groupe: "Rémunération", format: "euro", rh: true },
  { cle: "salaire_annuel", libelle: "Salaire annuel brut", groupe: "Rémunération", format: "euro", rh: true },
  { cle: "prime_mobilite", libelle: "Forfait mobilité mensuel", groupe: "Rémunération", format: "euro", rh: true },
  { cle: "solde_cp", libelle: "Solde de congés payés", groupe: "Temps et congés", format: "decimal" },
  { cle: "solde_rtt", libelle: "Solde de RTT", groupe: "Temps et congés", format: "decimal" },
  { cle: "jours_absence", libelle: "Jours d'absence sur la période", groupe: "Temps et congés", format: "decimal", periode: true },
  { cle: "jours_cp", libelle: "Jours de congés payés pris sur la période", groupe: "Temps et congés", format: "decimal", periode: true },
  { cle: "jours_maladie", libelle: "Jours de maladie sur la période", groupe: "Temps et congés", format: "decimal", periode: true },
  { cle: "nb_demandes", libelle: "Demandes d'absence sur la période", groupe: "Temps et congés", format: "entier", periode: true },
  { cle: "adresse", libelle: "Adresse", groupe: "Informations personnelles", format: "texte", rh: true },
  { cle: "code_postal", libelle: "Code postal", groupe: "Informations personnelles", format: "texte", rh: true },
  { cle: "ville", libelle: "Ville", groupe: "Informations personnelles", format: "texte", rh: true },
  { cle: "telephone", libelle: "Téléphone", groupe: "Informations personnelles", format: "texte", rh: true },
  { cle: "email_perso", libelle: "E-mail personnel", groupe: "Informations personnelles", format: "texte", rh: true },
  { cle: "situation_familiale", libelle: "Situation familiale", groupe: "Informations personnelles", format: "texte", rh: true },
  { cle: "enfants", libelle: "Enfants à charge", groupe: "Informations personnelles", format: "entier", rh: true },
  { cle: "contact_urgence", libelle: "Contact d'urgence", groupe: "Informations personnelles", format: "texte", rh: true },
  { cle: "mode_deplacement", libelle: "Mode de déplacement", groupe: "Informations personnelles", format: "texte" },
  { cle: "niveau_formation", libelle: "Niveau de formation", groupe: "Formation et compétences", format: "texte" },
  { cle: "competences", libelle: "Compétences clés", groupe: "Formation et compétences", format: "texte" },
  { cle: "formations_suivies", libelle: "Formations suivies sur la période", groupe: "Formation et compétences", format: "entier", periode: true },
  { cle: "heures_formation", libelle: "Heures de formation sur la période", groupe: "Formation et compétences", format: "decimal", periode: true },
  { cle: "derniere_formation", libelle: "Dernière formation suivie", groupe: "Formation et compétences", format: "texte" },
  { cle: "habilitations", libelle: "Habilitations valides", groupe: "Formation et compétences", format: "entier" },
  { cle: "dernier_entretien", libelle: "Date du dernier entretien annuel", groupe: "Carrière et entretiens", format: "date" },
  { cle: "note_entretien", libelle: "Appréciation globale (1 à 4)", groupe: "Carrière et entretiens", format: "entier" },
  { cle: "souhaits_evolution", libelle: "Souhaits d'évolution", groupe: "Carrière et entretiens", format: "texte" },
  { cle: "potentiel", libelle: "Potentiel (1 à 3)", groupe: "Carrière et entretiens", format: "entier", rh: true },
  { cle: "derniere_visite", libelle: "Dernière visite médicale", groupe: "Santé et sécurité", format: "date" },
  { cle: "type_visite", libelle: "Type de la dernière visite", groupe: "Santé et sécurité", format: "texte" },
];
export const COLONNE = new Map(COLONNES.map((c) => [c.cle, c]));

export const POPULATIONS = { a_date: "Salariés présents à la date", periode: "Salariés présents sur la période", entres: "Entrées sur la période", sortis: "Sorties sur la période", tous: "Tous (y compris sortis)" } as const;
export type Population = keyof typeof POPULATIONS;
export const FILTRES = ["service", "societe", "etablissement", "csp", "manager", "type_contrat", "recherche", "personnes"] as const;
export type Definition = { colonnes: string[]; filtres: Record<string, string>; population: Population };
export type Parametres = { date: string; debut: string; fin: string };

/** Le rapport demande-t-il une période (colonnes sur période ou population d'entrées/sorties) ou une date ? */
export const besoinPeriode = (d: Definition) => d.population !== "a_date" && d.population !== "tous" || d.colonnes.some((c) => COLONNE.get(c)?.periode);

const estDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
type Source = URLSearchParams | FormData | Record<string, string | string[] | undefined>;
const tous = (src: Source, k: string): string[] => src instanceof URLSearchParams || src instanceof FormData ? src.getAll(k).map(String) : ([] as string[]).concat(src[k] ?? []);
const un = (src: Source, k: string) => tous(src, k)[0] ?? "";

/** Lit une définition depuis un formulaire ou une URL. Colonnes inconnues ignorées, ordre du catalogue. */
export function lireDefinition(src: Source): Definition {
  const choisies = new Set(tous(src, "c"));
  const colonnes = COLONNES.filter((c) => choisies.has(c.cle)).map((c) => c.cle);
  const filtres: Record<string, string> = {};
  for (const f of FILTRES) {
    // « personnes » : matricules choisis dans les suggestions (lot 67), séparés par des virgules
    const v = f === "personnes" ? [...new Set(tous(src, "f_personnes").join(",").split(",").map((x) => x.trim()).filter((x) => /^\d{1,9}$/.test(x)))].slice(0, 100).join(",") : un(src, `f_${f}`).trim().slice(0, 80);
    if (v) filtres[f] = v;
  }
  const p = un(src, "population");
  return { colonnes, filtres, population: (p in POPULATIONS ? p : "a_date") as Population };
}
export function lireParametres(src: Source, ref: string): Parametres {
  const date = estDate(un(src, "date")) ? un(src, "date") : ref;
  const debutDefaut = `${ref.slice(0, 4)}-01-01`;
  let debut = estDate(un(src, "debut")) ? un(src, "debut") : debutDefaut, fin = estDate(un(src, "fin")) ? un(src, "fin") : ref;
  if (debut > fin) [debut, fin] = [fin, debut];
  return { date, debut, fin };
}
/** Dates réellement saisies (les champs restent vides par défaut ; le calcul utilise alors la date de référence et le 1er janvier). */
export function parametresSaisis(src: Source): Partial<Parametres> {
  const o: Partial<Parametres> = {};
  for (const k of ["date", "debut", "fin"] as const) if (estDate(un(src, k))) o[k] = un(src, k);
  return o;
}
/** Partage avec un service : tout le service (« RH ») ou seulement ses managers (« RH:managers »). */
export const partageService = (v: string) => { const [service, cible] = v.split(":"); return { service, managers: cible === "managers" }; };
/** Paramètres d'URL pour rejouer une définition (prévisualisation, export). */
export function versRecherche(d: Definition, p?: Partial<Parametres>, extra: Record<string, string> = {}): string {
  const u = new URLSearchParams();
  for (const c of d.colonnes) u.append("c", c);
  for (const [k, v] of Object.entries(d.filtres)) u.set(`f_${k}`, v);
  u.set("population", d.population);
  for (const [k, v] of Object.entries({ ...p, ...extra })) if (v) u.set(k, String(v));
  return u.toString();
}

export type Personne = { id: number; embauche: string; sortie: string | null };
/** Appartenance à la population selon la date ou la période. */
export function dansPopulation(x: Personne, pop: Population, p: Parametres): boolean {
  const present = (deb: string, fin: string) => x.embauche <= fin && (!x.sortie || x.sortie >= deb);
  switch (pop) {
    case "a_date": return x.embauche <= p.date && (!x.sortie || x.sortie > p.date);
    case "periode": return present(p.debut, p.fin);
    case "entres": return x.embauche >= p.debut && x.embauche <= p.fin;
    case "sortis": return !!x.sortie && x.sortie >= p.debut && x.sortie <= p.fin;
    default: return true;
  }
}
/** Jours (ouvrés approximés au prorata) d'une absence comprise dans la période. */
export function joursDansPeriode(a: { dateDebut: string; dateFin: string; jours: number }, deb: string, fin: string): number {
  const d1 = a.dateDebut > deb ? a.dateDebut : deb, d2 = a.dateFin < fin ? a.dateFin : fin;
  if (d1 > d2) return 0;
  const j = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86400000;
  const total = j(a.dateFin) - j(a.dateDebut) + 1, dedans = j(d2) - j(d1) + 1;
  return Math.round((a.jours * dedans) / total * 10) / 10;
}
export const anneesEntre = (de: string, a: string) => Math.max(0, (Date.parse(a) - Date.parse(de)) / (365.25 * 86400000));

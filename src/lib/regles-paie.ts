/**
 * Référentiel des règles de paie sourcées (lot 34). Fonctions pures.
 * Aucune valeur n'est présentée comme officielle : chaque règle porte sa source, sa date d'effet et son statut de validation.
 * Les valeurs fournies pour la démonstration sont marquées « fictives » et doivent être remplacées après validation par un expert.
 */

export const ORIGINES = { legal: "Loi / règlement national", idcc: "Convention collective (IDCC 2216)", accord: "Accord d'entreprise ou d'établissement", employeur: "Décision unilatérale de l'employeur", individuel: "Paramètre individuel du salarié" } as const;
export type Origine = keyof typeof ORIGINES;
export const STATUTS = { brouillon: "Brouillon", a_valider: "À valider", valide: "Validée", suspendu: "Suspendue", expire: "Expirée" } as const;
export type StatutRegle = keyof typeof STATUTS;
export const CATEGORIES = { minimum_salaire: "Salaire minimum", prime: "Prime / gratification", majoration: "Majoration (nuit, dimanche, heures sup.)", absence: "Absences et maintien de salaire", indemnite: "Indemnités", temps: "Temps de travail (GTA)", autre: "Autre" } as const;
export type CategorieRegle = keyof typeof CATEGORIES;

export type Regle = {
  id: number; code: string; nom: string; description: string; categorie: CategorieRegle; origine: Origine; reference: string; url: string;
  datePublication: string | null; dateEffet: string; dateFin: string | null; population: string; valeur: number | null; unite: string; conditions: string;
  priorite: number; statut: StatutRegle; fictive: boolean; version: number; idAuteur: number | null; idValideur: number | null;
};

export type SaisieRegle = Omit<Regle, "id" | "statut" | "version" | "idAuteur" | "idValideur">;

/** Contrôle de saisie : messages lisibles. */
export function verifierRegle(r: SaisieRegle): string[] {
  const e: string[] = [];
  if (!/^[A-Z0-9_]{2,40}$/.test(r.code)) e.push("Code : 2 à 40 caractères en majuscules, chiffres ou « _ ».");
  if (r.nom.trim().length < 3) e.push("Nom : 3 caractères au moins.");
  if (!(r.categorie in CATEGORIES)) e.push("Catégorie inconnue.");
  if (!(r.origine in ORIGINES)) e.push("Origine juridique inconnue.");
  if (!r.reference.trim()) e.push("Référence (article, accord, décision) obligatoire : une règle sans source ne peut pas être validée.");
  if (r.url && !/^https:\/\/[^\s]+$/.test(r.url)) e.push("Adresse de la source : lien https attendu.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.dateEffet)) e.push("Date d'effet invalide.");
  if (r.dateFin && r.dateFin < r.dateEffet) e.push("La date de fin précède la date d'effet.");
  if (r.valeur !== null && !Number.isFinite(r.valeur)) e.push("Valeur numérique invalide.");
  if (r.categorie === "minimum_salaire" && !(r.valeur !== null && r.valeur > 0)) e.push("Un salaire minimum doit avoir une valeur positive.");
  return e;
}

export const enVigueur = (r: Pick<Regle, "dateEffet" | "dateFin" | "statut">, date: string) => r.statut === "valide" && r.dateEffet <= date && (!r.dateFin || r.dateFin >= date);
const vise = (r: Pick<Regle, "population">, classification: string) => r.population === "*" || r.population.trim().toLowerCase() === classification.trim().toLowerCase();

export type Retenue = { regle: Regle; conflit: Regle[] };
/**
 * Règle retenue pour un code, une date et une classification.
 * Plusieurs règles validées en vigueur avec des valeurs différentes = CONFLIT : on ne décide pas silencieusement.
 * La règle affichée est celle de plus haute priorité (à priorité égale, la population la plus précise, puis la valeur la plus favorable),
 * et le conflit est signalé pour validation humaine.
 */
export function regleRetenue(regles: Regle[], code: string, date: string, classification: string): Retenue | null {
  const c = regles.filter((r) => r.code === code && enVigueur(r, date) && vise(r, classification));
  if (!c.length) return null;
  c.sort((a, b) => b.priorite - a.priorite || Number(b.population !== "*") - Number(a.population !== "*") || (b.valeur ?? 0) - (a.valeur ?? 0));
  const regle = c[0];
  return { regle, conflit: c.slice(1).filter((r) => r.valeur !== regle.valeur) };
}

export type ComparaisonMinima = {
  legal: number; conventionnel: { valeur: number; regle: Regle } | null; entreprise: { valeur: number; regle: Regle } | null;
  contractuel: number; verse: number | null; applicable: number; source: string; ecart: number; conforme: boolean; conflits: Regle[]; fictif: boolean;
};

/**
 * Compare le salaire contractuel (et le salaire de base réellement versé) aux minima : légal (SMIC proratisé),
 * conventionnel (règle MIN_CONV de la classification) et d'entreprise (règle MIN_ENT). Le minimum applicable est le plus élevé.
 * Entrées en équivalent temps plein ; résultats exprimés pour le temps de travail du salarié (× taux de temps).
 */
export function comparerMinima(o: { regles: Regle[]; date: string; classification: string; tauxTemps: number; salaireContractuel: number; salaireVerse: number | null; smicMensuelTempsPlein: number; eligibleSmic: boolean }): ComparaisonMinima {
  const t = Math.min(1, Math.max(0, o.tauxTemps));
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const legal = o.eligibleSmic ? r2(o.smicMensuelTempsPlein * t) : 0;
  const conv = regleRetenue(o.regles, "MIN_CONV", o.date, o.classification), ent = regleRetenue(o.regles, "MIN_ENT", o.date, o.classification);
  const conventionnel = conv && conv.regle.valeur !== null ? { valeur: r2(conv.regle.valeur * t), regle: conv.regle } : null;
  const entreprise = ent && ent.regle.valeur !== null ? { valeur: r2(ent.regle.valeur * t), regle: ent.regle } : null;
  const candidats: [number, string][] = [[legal, "SMIC (minimum légal)"]];
  if (conventionnel) candidats.push([conventionnel.valeur, `Minimum conventionnel : ${conventionnel.regle.reference}`]);
  if (entreprise) candidats.push([entreprise.valeur, `Minimum d'entreprise : ${entreprise.regle.reference}`]);
  candidats.sort((a, b) => b[0] - a[0]);
  const [applicable, source] = candidats[0];
  const contractuel = r2(o.salaireContractuel * t), verse = o.salaireVerse === null ? null : r2(o.salaireVerse * t); // salaires exprimés en équivalent temps plein
  const retenu = Math.min(contractuel, verse ?? contractuel);
  const ecart = r2(retenu - applicable);
  const fictif = (source.startsWith("Minimum conventionnel") && !!conventionnel?.regle.fictive) || (source.startsWith("Minimum d'entreprise") && !!entreprise?.regle.fictive);
  return { legal, conventionnel, entreprise, contractuel, verse, applicable, source, ecart, conforme: ecart >= -0.01, conflits: [...(conv?.conflit ?? []), ...(ent?.conflit ?? [])], fictif };
}

/** Grille FICTIVE de démonstration (temps plein, EUR/mois) : NE SONT PAS les valeurs officielles de l'IDCC 2216. */
export const MINIMA_DEMO: [string, number][] = [
  ["Employé N1", 1870], ["Employé N2", 1880], ["Employé N3", 1895], ["TAM N1", 1910], ["TAM N2", 1960], ["TAM N3", 2020], ["Cadre", 2150], ["Cadre confirmé", 2400],
];

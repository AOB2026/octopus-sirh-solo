import { ajouterJours } from "./gta";

/** Règles de la formation : calculs purs, sans base de données. */
export const TYPES_FORMATION = ["présentiel", "distanciel", "mixte"] as const;
export const STATUTS_FORMATION = ["Planifiée", "En cours", "Terminée", "Annulée"] as const;
export const DOMAINES_PAR_DEFAUT = ["Informatique", "Sécurité", "Management", "Juridique", "Technique métier", "Langues"] as const;
export const DELAI_ANNULATION_JOURS = 7;
export const FENETRE_RENOUVELLEMENT_JOURS = 90;

export const STATUTS_INSCRIPTION = ["en_attente_manager", "validee_manager", "confirmee", "refusee", "annulee"] as const;
export type StatutInscription = (typeof STATUTS_INSCRIPTION)[number];
export const LIBELLE_INSCRIPTION: Record<StatutInscription, string> = {
  en_attente_manager: "En attente du manager", validee_manager: "En attente de confirmation RH", confirmee: "Confirmée", refusee: "Refusée", annulee: "Annulée",
};
/** Inscriptions qui occupent une place ou la réservent (tout sauf refusée / annulée). */
export const ACTIVES: StatutInscription[] = ["en_attente_manager", "validee_manager", "confirmee"];

/** Ajoute des mois à une date ISO en conservant la fin de mois (31 janvier + 1 mois = 28 février). */
export function ajouterMois(iso: string, n: number): string {
  const [a, m, j] = iso.split("-").map(Number);
  const t = a * 12 + (m - 1) + n, an = Math.floor(t / 12), mo = (t % 12) + 1;
  const dernier = new Date(Date.UTC(an, mo, 0)).getUTCDate();
  return `${an}-${String(mo).padStart(2, "0")}-${String(Math.min(j, dernier)).padStart(2, "0")}`;
}

export type EtatHabilitation = "valide" | "a_renouveler" | "expiree" | "manquante";
export const LIBELLE_ETAT: Record<EtatHabilitation, string> = { valide: "Valide", a_renouveler: "À renouveler", expiree: "Expirée", manquante: "Non obtenue" };

/** Statut d'une habilitation à la date de référence : expirée si la date est dépassée, à renouveler dans les 90 jours qui précèdent. */
export function etatHabilitation(dateExpiration: string | null, ref: string): { etat: EtatHabilitation; jours: number | null } {
  if (!dateExpiration) return { etat: "manquante", jours: null };
  const jours = joursEntre(ref, dateExpiration);
  if (jours < 0) return { etat: "expiree", jours };
  if (jours <= FENETRE_RENOUVELLEMENT_JOURS) return { etat: "a_renouveler", jours };
  return { etat: "valide", jours };
}

export function joursEntre(de: string, a: string): number {
  const t = (s: string) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(a) - t(de)) / 86400000);
}

const liste = (s: string | null | undefined) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const normaliser = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Population concernée : tout le monde si aucun critère ; sinon les personnes dont le service OU l'intitulé de poste correspond. */
export function estConcerne(h: { services: string | null; postes: string | null }, p: { codeService: string; intitulePoste: string }): boolean {
  const services = liste(h.services).map((x) => x.toUpperCase()), postes = liste(h.postes).map(normaliser);
  if (services.length === 0 && postes.length === 0) return true;
  return services.includes(p.codeService.toUpperCase()) || postes.some((k) => normaliser(p.intitulePoste).includes(k));
}

export function placesRestantes(places: number, confirmees: number): number { return Math.max(0, places - confirmees); }

/** Annulation possible jusqu'à 7 jours avant le début de la session. */
export function peutAnnuler(dateDebutSession: string, ref: string): boolean { return joursEntre(ref, dateDebutSession) >= DELAI_ANNULATION_JOURS; }

export function statutSession(debut: string, fin: string, ref: string): "à venir" | "en cours" | "terminée" {
  return ref < debut ? "à venir" : ref > fin ? "terminée" : "en cours";
}

/** Compétences du CSV (séparées par « | ») qui n'apparaissent dans aucune formation suivie (intitulé, domaine ou objectifs). */
export function ecartsCompetences(competences: string | null, formationsSuivies: { intitule: string; domaine: string; objectifs: string | null }[]): { couvertes: string[]; ecarts: string[] } {
  const cles = (competences ?? "").split(/[|│]/).map((x) => x.trim()).filter(Boolean);
  const texte = normaliser(formationsSuivies.map((f) => `${f.intitule} ${f.domaine} ${f.objectifs ?? ""}`).join(" "));
  const couvertes: string[] = [], ecarts: string[] = [];
  for (const c of cles) (texte.includes(normaliser(c)) ? couvertes : ecarts).push(c);
  return { couvertes, ecarts };
}

export function validerFormation(f: { intitule: string; dureeHeures: number; coutUnitaire: number; organisme: string; typeFormation: string; domaine: string; statut: string }): string | null {
  if (f.intitule.trim().length < 3) return "L'intitulé est obligatoire (3 caractères minimum).";
  if (!(f.dureeHeures > 0) || f.dureeHeures > 2000) return "La durée doit être comprise entre 0,5 et 2 000 heures.";
  if (!(f.coutUnitaire >= 0) || f.coutUnitaire > 100000) return "Le coût unitaire est invalide.";
  if (f.organisme.trim().length < 2) return "L'organisme est obligatoire.";
  if (!(TYPES_FORMATION as readonly string[]).includes(f.typeFormation)) return "Type de formation inconnu.";
  if (f.domaine.trim().length < 2) return "Le domaine est obligatoire.";
  if (!(STATUTS_FORMATION as readonly string[]).includes(f.statut)) return "Statut de formation inconnu.";
  return null;
}

export { ajouterJours };

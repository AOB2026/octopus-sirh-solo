/** Module Entrée (lot 51) : postes et contrats d'embauche. Fonctions pures. */
import { ajouterJours } from "./gta";

export const STATUTS_CONTRAT = {
  attente_rh: "Validation RH", attente_manager: "Validation du manager", attente_rrh: "Signature du RRH",
  attente_salarie: "Signature électronique du salarié", signe: "Signé par le salarié", profil_cree: "Profil salarié créé", refuse: "Refusé", annule: "Annulé",
} as const;
export type StatutContrat = keyof typeof STATUTS_CONTRAT;
export const CIRCUIT: StatutContrat[] = ["attente_rh", "attente_manager", "attente_rrh", "attente_salarie", "signe", "profil_cree"];
export const etapeSuivante = (s: StatutContrat): StatutContrat | null => { const i = CIRCUIT.indexOf(s); return i >= 0 && i < CIRCUIT.length - 1 ? CIRCUIT[i + 1] : null; };
export const TYPES_CONTRAT = ["CDI", "CDD", "Alternance", "Stage"] as const;
export const STATUTS_POSTE = { ouvert: "Ouvert", pourvu: "Pourvu", ferme: "Fermé" } as const;

/** Code poste suivant pour un service : SERVICE-001, SERVICE-002… */
export function codeSuivant(service: string, existants: string[]): string {
  const p = `${service.toUpperCase()}-`;
  const max = existants.filter((c) => c.startsWith(p)).map((c) => Number(c.slice(p.length))).filter(Number.isFinite).reduce((a, b) => Math.max(a, b), 0);
  return `${p}${String(max + 1).padStart(3, "0")}`;
}

const mois = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + (Number(b.slice(8)) >= Number(a.slice(8)) ? 0 : -1);

export type SaisieContrat = { prenom: string; nom: string; emailPerso: string; dateNaissance: string; typeContrat: string; dateDebut: string; dateFin: string | null; salaireBrut: number; tauxTemps: number };
/** Contrôles avant création : identité, dates, durée maximale du CDD (18 mois, art. L1242-8-1), salaire au moins égal au SMIC au prorata. */
export function controlerContrat(c: SaisieContrat, ref: string, smicMensuel: number): string | null {
  if (c.prenom.trim().length < 2 || c.nom.trim().length < 2) return "Prénom et nom obligatoires.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.emailPerso.trim())) return "E-mail personnel invalide : il sert à envoyer le contrat à signer.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.dateNaissance) || mois(c.dateNaissance, ref) < 16 * 12) return "Date de naissance invalide (16 ans minimum).";
  if (!(TYPES_CONTRAT as readonly string[]).includes(c.typeContrat)) return "Type de contrat inconnu.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.dateDebut) || c.dateDebut < ajouterJours(ref, -7)) return "Date de début invalide (au plus tôt la semaine dernière).";
  if (c.typeContrat === "CDI" && c.dateFin) return "Un CDI n'a pas de date de fin.";
  if (c.typeContrat !== "CDI") {
    if (!c.dateFin || c.dateFin <= c.dateDebut) return "Date de fin obligatoire et postérieure au début pour ce contrat.";
    if (c.typeContrat === "CDD" && mois(c.dateDebut, ajouterJours(c.dateFin, 1)) > 18) return "Un CDD ne peut pas dépasser 18 mois, renouvellements compris (art. L1242-8-1).";
  }
  if (!(c.tauxTemps > 0 && c.tauxTemps <= 1)) return "Temps de travail entre 1 % et 100 %.";
  if (["CDI", "CDD"].includes(c.typeContrat) && c.salaireBrut < Math.round(smicMensuel * c.tauxTemps * 100) / 100) return `Salaire inférieur au SMIC au prorata (${(Math.round(smicMensuel * c.tauxTemps * 100) / 100).toLocaleString("fr-FR")} €).`;
  if (!(c.salaireBrut > 0 && c.salaireBrut < 50000)) return "Salaire invalide.";
  return null;
}

/** Adresse e-mail professionnelle : initiale du prénom + nom, sans accents ; suffixe numérique si déjà prise. */
export function emailPro(prenom: string, nom: string, pris: Set<string>): string {
  const n = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const base = `${n(prenom)[0] ?? "x"}.${n(nom)}`;
  for (let i = 0; ; i++) { const e = `${base}${i ? i + 1 : ""}@entreprise.fr`; if (!pris.has(e)) return e; }
}

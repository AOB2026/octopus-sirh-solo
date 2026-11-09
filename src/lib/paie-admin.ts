/** Volet administratif de la paie : validation des données du dossier de paie (IBAN, BIC, numéro de Sécurité sociale). Fonctions pures. */

export const MODES_PAS = ["neutre", "personnalise", "individualise", "aucun"] as const;
export const LIBELLE_MODE_PAS: Record<string, string> = { neutre: "Taux neutre (grille)", personnalise: "Taux personnalisé", individualise: "Taux individualisé", aucun: "Aucun prélèvement" };
export const CATEGORIES_FORCEES = ["", "cadre", "non_cadre", "apprenti", "stagiaire"] as const;

export type DossierPaie = {
  numeroSecu: string; iban: string; bic: string; modePaiement: "virement" | "cheque";
  pasMode: (typeof MODES_PAS)[number]; pasTaux: number;
  mutuelle: "affilie" | "dispense"; motifDispense: string; prevoyance: boolean;
  abonnementTransport: number; titresRestaurant: boolean; situationFamiliale: string; categorie: string;
};
export const DOSSIER_PAR_DEFAUT: DossierPaie = {
  numeroSecu: "", iban: "", bic: "", modePaiement: "virement", pasMode: "neutre", pasTaux: 0, mutuelle: "affilie", motifDispense: "",
  prevoyance: true, abonnementTransport: 0, titresRestaurant: true, situationFamiliale: "", categorie: "",
};

export const compacter = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/** IBAN : forme, longueur française (27) et clé de contrôle (modulo 97). */
export function ibanValide(brut: string): boolean {
  const s = compacter(brut);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith("FR") && s.length !== 27) return false;
  const r = s.slice(4) + s.slice(0, 4);
  let reste = 0;
  for (const ch of r) { const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55); for (const d of v) reste = (reste * 10 + Number(d)) % 97; }
  return reste === 1;
}
export const bicValide = (b: string) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(compacter(b));

/** Numéro de Sécurité sociale (NIR) : 13 caractères + clé à 2 chiffres (97 − n mod 97) ; Corse 2A/2B gérée. */
export function nirValide(brut: string): boolean {
  const s = compacter(brut);
  if (!/^[12478]\d{2}(0[1-9]|1[0-2]|[2-9]\d)(\d{2}|2A|2B)\d{6}\d{2}$/.test(s) || s.length !== 15) return false;
  let corps = s.slice(0, 13); const cle = Number(s.slice(13));
  if (corps.slice(5, 7) === "2A") corps = corps.slice(0, 5) + "19" + corps.slice(7);
  else if (corps.slice(5, 7) === "2B") corps = corps.slice(0, 5) + "18" + corps.slice(7);
  return 97 - Number(BigInt(corps) % 97n) === cle;
}

export const masquerIban = (iban: string | null) => { const s = compacter(iban ?? ""); return s.length < 8 ? "" : `${s.slice(0, 4)} •••• •••• •••• ${s.slice(-4)}`; };
export const masquerNir = (nir: string | null) => { const s = compacter(nir ?? ""); return s.length < 8 ? "" : `${s[0]} ${s.slice(1, 3)} •• •• ••• ••• ${s.slice(-2)}`; };
export const formaterIban = (iban: string) => compacter(iban).replace(/(.{4})/g, "$1 ").trim();
export const formaterNir = (nir: string) => { const s = compacter(nir); return s.length === 15 ? `${s[0]} ${s.slice(1, 3)} ${s.slice(3, 5)} ${s.slice(5, 7)} ${s.slice(7, 10)} ${s.slice(10, 13)} ${s.slice(13)}` : s; };

/** Contrôle d'un dossier saisi : renvoie les erreurs lisibles (vide = valide). */
export function verifierDossier(d: DossierPaie): string[] {
  const e: string[] = [];
  if (d.numeroSecu.trim() && !nirValide(d.numeroSecu)) e.push("Numéro de Sécurité sociale invalide (15 caractères, clé de contrôle incorrecte).");
  if (d.iban.trim() && !ibanValide(d.iban)) e.push("IBAN invalide (longueur ou clé de contrôle incorrecte).");
  if (d.bic.trim() && !bicValide(d.bic)) e.push("BIC invalide (8 ou 11 caractères).");
  if (!(MODES_PAS as readonly string[]).includes(d.pasMode)) e.push("Mode de prélèvement à la source inconnu.");
  if ((d.pasMode === "personnalise" || d.pasMode === "individualise") && !(Number.isFinite(d.pasTaux) && d.pasTaux >= 0 && d.pasTaux <= 60)) e.push("Taux de prélèvement à la source : entre 0 et 60 % attendu.");
  if (d.mutuelle === "dispense" && !d.motifDispense.trim()) e.push("Un motif est obligatoire pour une dispense de mutuelle.");
  if (!(Number.isFinite(d.abonnementTransport) && d.abonnementTransport >= 0 && d.abonnementTransport <= 500)) e.push("Abonnement de transport : montant entre 0 et 500 € attendu.");
  if (!(CATEGORIES_FORCEES as readonly string[]).includes(d.categorie)) e.push("Catégorie inconnue.");
  if (d.modePaiement !== "virement" && d.modePaiement !== "cheque") e.push("Mode de paiement inconnu.");
  return e;
}

/** Éléments manquants pour pouvoir payer correctement la personne. */
export function manquesDossier(d: DossierPaie | null): string[] {
  if (!d) return ["Dossier de paie non créé"];
  const m: string[] = [];
  if (!d.numeroSecu.trim()) m.push("Numéro de Sécurité sociale");
  if (d.modePaiement === "virement" && !d.iban.trim()) m.push("IBAN");
  if (d.pasMode === "neutre") m.push("Taux de prélèvement à la source (taux neutre appliqué)");
  return m;
}

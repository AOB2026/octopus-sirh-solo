/** Déclarations de changement de situation (lot 48) : types, champs et contrôles. Fonctions pures, utilisables côté navigateur. */
export type Champ = { cle: string; libelle: string; type?: "text" | "date" | "select" | "tel" | "email"; options?: Record<string, string>; requis?: boolean; aide?: string; max?: number };
export type TypeDecl = { libelle: string; aide: string; justificatif: "obligatoire" | "facultatif" | "aucun"; libelleJustificatif?: string; champs: Champ[]; info?: string };

export const SITUATIONS = { celibataire: "Célibataire", marie: "Marié(e)", pacse: "Pacsé(e)", concubinage: "En concubinage", divorce: "Divorcé(e)", separe: "Séparé(e)", veuf: "Veuf ou veuve" } as const;

export const TYPES_DECL = {
  nom: { libelle: "Changement de nom d'usage", aide: "Après un mariage, un divorce ou un changement d'état civil.", justificatif: "obligatoire", libelleJustificatif: "Acte d'état civil ou pièce d'identité à jour",
    champs: [{ cle: "nomUsage", libelle: "Nouveau nom d'usage", requis: true, max: 60 }, { cle: "motif", libelle: "Motif", type: "select", options: { mariage: "Mariage", divorce: "Divorce", pacs: "PACS", autre: "Autre" }, requis: true }] },
  rib: { libelle: "Changement de coordonnées bancaires (RIB)", aide: "Votre salaire sera versé sur ce compte à partir de la prochaine paie après validation.", justificatif: "obligatoire", libelleJustificatif: "RIB à votre nom",
    champs: [{ cle: "iban", libelle: "IBAN", requis: true, aide: "Exemple : FR76 3000 6000 0112 3456 7890 189", max: 42 }, { cle: "bic", libelle: "BIC", requis: true, max: 11 }, { cle: "titulaire", libelle: "Titulaire du compte", requis: true, max: 80 }] },
  adresse: { libelle: "Changement d'adresse", aide: "Votre adresse sert aux courriers, au bulletin de paie et à la prime mobilité.", justificatif: "facultatif", libelleJustificatif: "Justificatif de domicile",
    champs: [{ cle: "adresse", libelle: "Adresse (numéro et rue)", requis: true, max: 120 }, { cle: "codePostal", libelle: "Code postal", requis: true, max: 5 }, { cle: "ville", libelle: "Ville", requis: true, max: 60 }, { cle: "dateEffet", libelle: "Date du déménagement", type: "date", requis: true }] },
  naissance: { libelle: "Naissance ou adoption d'un enfant", aide: "Met à jour votre nombre d'enfants (mutuelle, congés pour enfant à charge).", justificatif: "obligatoire", libelleJustificatif: "Acte de naissance ou extrait du livret de famille",
    champs: [{ cle: "prenomEnfant", libelle: "Prénom de l'enfant", requis: true, max: 40 }, { cle: "dateNaissance", libelle: "Date de naissance ou d'arrivée", type: "date", requis: true }],
    info: "Vous avez droit à un congé de naissance de 3 jours (art. L3142-4) et, pour le second parent, à un congé de paternité et d'accueil de 25 jours calendaires (art. L1225-35). Déposez-les dans Absences." },
  situation: { libelle: "Changement de situation familiale", aide: "Mariage, PACS, séparation…", justificatif: "facultatif", libelleJustificatif: "Acte ou attestation",
    champs: [{ cle: "situation", libelle: "Nouvelle situation", type: "select", options: SITUATIONS, requis: true }, { cle: "dateEffet", libelle: "Depuis le", type: "date", requis: true }],
    info: "Un mariage ou un PACS ouvre droit à 4 jours de congé (art. L3142-4)." },
  coordonnees: { libelle: "Téléphone, e-mail personnel, personne à prévenir", aide: "Coordonnées utilisées en cas d'urgence ou après votre départ (coffre-fort numérique).", justificatif: "aucun",
    champs: [{ cle: "telephone", libelle: "Téléphone", type: "tel", max: 20 }, { cle: "emailPerso", libelle: "E-mail personnel", type: "email", max: 120 }, { cle: "contactUrgence", libelle: "Personne à prévenir (nom et téléphone)", max: 120 }] },
} as const satisfies Record<string, TypeDecl>;
export type TypeDeclaration = keyof typeof TYPES_DECL;
export const estTypeDecl = (t: string): t is TypeDeclaration => Object.hasOwn(TYPES_DECL, t);
export const STATUTS_DECL = { soumise: "En attente de validation RH", appliquee: "Validée et appliquée", refusee: "Refusée", annulee: "Annulée" } as const;
export type StatutDecl = keyof typeof STATUTS_DECL;

export const normaliserIban = (s: string) => s.replace(/\s+/g, "").toUpperCase();
/** Contrôle de l'IBAN par la clé modulo 97 (norme ISO 13616). */
export function ibanValide(s: string): boolean {
  const i = normaliserIban(s);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(i)) return false;
  if (i.startsWith("FR") && i.length !== 27) return false;
  const r = (i.slice(4) + i.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let m = 0;
  for (const ch of r) m = (m * 10 + Number(ch)) % 97;
  return m === 1;
}
export const bicValide = (s: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s.trim().toUpperCase());
/** IBAN masqué pour l'affichage hors RH : FR76 **** … 0189. */
export const masquerIban = (s: string) => { const i = normaliserIban(s); return i.length < 8 ? "****" : `${i.slice(0, 4)} **** **** ${i.slice(-4)}`; };

export function validerDeclaration(type: string, d: Record<string, string>, aJustificatif: boolean, aujourdhui: string): { ok: true; donnees: Record<string, string> } | { ok: false; erreur: string } {
  if (!estTypeDecl(type)) return { ok: false, erreur: "Type de déclaration inconnu." };
  const t: TypeDecl = TYPES_DECL[type];
  const out: Record<string, string> = {};
  for (const c of t.champs) {
    const v = (d[c.cle] ?? "").trim();
    if (!v) { if (c.requis) return { ok: false, erreur: `${c.libelle} : champ obligatoire.` }; continue; }
    if (c.max && v.length > c.max) return { ok: false, erreur: `${c.libelle} : ${c.max} caractères au maximum.` };
    if (c.type === "date") { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, erreur: `${c.libelle} : date invalide.` }; if (v > aujourdhui && type === "naissance") return { ok: false, erreur: "La date de naissance ne peut pas être dans le futur." }; }
    if (c.type === "select" && c.options && !(v in c.options)) return { ok: false, erreur: `${c.libelle} : valeur inconnue.` };
    if (c.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, erreur: "E-mail personnel invalide." };
    if (c.type === "tel" && !/^\+?[\d .-]{8,20}$/.test(v)) return { ok: false, erreur: "Numéro de téléphone invalide." };
    out[c.cle] = v;
  }
  if (type === "rib") {
    if (!ibanValide(out.iban)) return { ok: false, erreur: "IBAN invalide (vérifiez la saisie : la clé de contrôle ne correspond pas)." };
    if (!bicValide(out.bic)) return { ok: false, erreur: "BIC invalide (8 ou 11 caractères)." };
    out.iban = normaliserIban(out.iban); out.bic = out.bic.toUpperCase();
  }
  if (type === "adresse" && !/^\d{5}$/.test(out.codePostal)) return { ok: false, erreur: "Code postal invalide (5 chiffres)." };
  if (type === "coordonnees" && Object.keys(out).length === 0) return { ok: false, erreur: "Renseignez au moins une coordonnée." };
  if (t.justificatif === "obligatoire" && !aJustificatif) return { ok: false, erreur: `Joignez le justificatif : ${t.libelleJustificatif}.` };
  return { ok: true, donnees: out };
}

/** Résumé lisible de la déclaration ; l'IBAN est masqué sauf pour la RH. */
export function resumeDeclaration(type: string, d: Record<string, string>, complet: boolean): string {
  if (!estTypeDecl(type)) return "";
  const t: TypeDecl = TYPES_DECL[type];
  return t.champs.filter((c) => d[c.cle]).map((c) => {
    let v = d[c.cle];
    if (c.cle === "iban" && !complet) v = masquerIban(v);
    if (c.options) v = c.options[v] ?? v;
    if (c.type === "date") v = v.split("-").reverse().join("/");
    return `${c.libelle} : ${v}`;
  }).join(" · ");
}
